// 開発用スクリプトの共通処理。Markdown の読み取りと、生成一覧の書き出し。
import fs from 'node:fs';
import path from 'node:path';

const BOM = String.fromCharCode(0xfeff);
export const stripBom = s => (s.startsWith(BOM) ? s.slice(1) : s);

export function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// コードブロックを始める行なら、その区切り（``` や ~~~）を返す。始めない行なら null。
// バッククォートの後に同じ記号が続く行は、1行で閉じるコードなので始まりではない。
export function openFence(line) {
  return /^ {0,3}(`{3,}(?!.*`)|~{3,})/.exec(line)?.[1] ?? null;
}
// 閉じる行は、開始と同じ記号で、開始以上の長さを持つ。
export function closesFence(line, fence) {
  return new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(line);
}

// 本文を行に分け、コードブロックの外にある行かどうかを添えて返す。
export function markdownLines(text) {
  let fence = null;
  return text.split('\n').map(line => {
    if (fence) {
      if (closesFence(line, fence)) fence = null;
      return { line, outside: false };
    }
    fence = openFence(line);
    return { line, outside: !fence };
  });
}

// 本文から「## 見出し」の節の内容を返す。節がなければ null。
export function section(text, heading) {
  const lines = markdownLines(text);
  const start = lines.findIndex(l => l.outside && l.line === `## ${heading}`);
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && l.outside && l.line.startsWith('## '));
  return lines.slice(start + 1, end < 0 ? undefined : end).map(l => l.line).join('\n').trim();
}

export function markdownTable(header, rows) {
  return [header, header.map(() => '---'), ...rows].map(cells => `| ${cells.join(' | ')} |`).join('\n');
}

// dir の直下の生成一覧を、expected（ファイル名 → 内容）に合わせる。
// marker は生成物の先頭の行、isGenerated は生成物のファイル名かどうか、command は作り直すコマンド。
// check が true なら書き換えず、一覧が最新でなければ失敗する。
export function syncGenerated(dir, expected, { marker, isGenerated, command }, check) {
  const exists = name => fs.existsSync(path.join(dir, name));
  const read = name => fs.readFileSync(path.join(dir, name), 'utf8');

  // 生成先にあるが、今回の一覧には含まれない古いページ。
  const stale = fs.readdirSync(dir).filter(name => isGenerated(name) && !expected.has(name));
  for (const name of [...expected.keys(), ...stale]) {
    if (exists(name)) assert(read(name).startsWith(marker), `手書きファイルを上書きできません: ${name}`);
  }
  const changed = [...expected].filter(([name, content]) => !exists(name) || read(name).replaceAll('\r\n', '\n') !== content);

  if (check) {
    const outdated = [...changed.map(([name]) => name), ...stale];
    assert(!outdated.length, `索引が未更新: ${outdated.join(', ')}（${command} で作り直してください）`);
    return;
  }
  for (const [name, content] of changed) fs.writeFileSync(path.join(dir, name), content);
  for (const name of stale) fs.unlinkSync(path.join(dir, name));
}
