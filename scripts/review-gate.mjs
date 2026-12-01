// 設計全体レビューの記録から、続行・終了・中止を判定する。
// 手順と条件は、開発計画の「設計全体レビューの手順と終了条件」に定める。
//
//   node review-gate.mjs <記録のファイル>

import { readFileSync } from 'node:fs';

/** 記録の表の行を読む。列は、回・日付・コミット・手順の版・構造の指摘・そのほかの指摘・扱い。 */
export function parseRecords(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split('|').map(cell => cell.trim());
    if (cells.length !== 9 || !/^\d+$/.test(cells[1])) continue;
    rows.push({
      round: Number(cells[1]),
      date: cells[2],
      commit: cells[3],
      version: Number(cells[4]),
      structural: Number(cells[5]),
      others: cells[6],
      action: cells[7],
    });
  }
  return rows;
}

/** 記録の形の誤りを返す。 */
export function validate(rows) {
  const problems = [];
  rows.forEach((row, index) => {
    if (row.round !== index + 1) problems.push(`${index + 1}行目: 回の番号が連番でない（${row.round}）`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) problems.push(`${row.round}回目: 日付の形が正しくない`);
    if (!/^[0-9a-f]{7,40}$/.test(row.commit)) problems.push(`${row.round}回目: コミットの形が正しくない`);
    if (!Number.isInteger(row.version) || row.version < 1) problems.push(`${row.round}回目: 手順の版が正しくない`);
    if (!Number.isInteger(row.structural) || row.structural < 0) problems.push(`${row.round}回目: 構造の指摘の件数が正しくない`);
    if (index > 0 && row.version < rows[index - 1].version) problems.push(`${row.round}回目: 手順の版が前の回より小さい`);
    if (row.action === '') problems.push(`${row.round}回目: 扱いが空である`);
  });
  return problems;
}

/**
 * 最新の手順の版の回だけを見て、判定する。版をまたいで件数を比べない。
 * - 終了: 最新の回の構造の指摘が0件
 * - 中止: 構造の指摘が2回続けて減らない。または、5回行っても0件にならない
 */
export function judge(rows) {
  const last = rows.at(-1);
  if (!last) return { status: '未実施', consultRequired: false };
  const counts = rows.filter(row => row.version === last.version).map(row => row.structural);
  if (last.structural === 0) return { status: '構造の指摘が0件', consultRequired: false, counts };
  const stalled = counts.length >= 3 && counts.at(-1) >= counts.at(-2) && counts.at(-2) >= counts.at(-3);
  const exhausted = counts.length >= 5;
  if (stalled || exhausted) {
    const reason = stalled ? '構造の指摘が2回続けて減っていない' : '5回行っても0件になっていない';
    return { status: `中止して利用者へ相談する（${reason}）`, consultRequired: true, counts };
  }
  return { status: '続行', consultRequired: false, counts };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').at(-1))) {
  const file = process.argv[2];
  if (!file) {
    console.error('使い方: review-gate.mjs <記録のファイル>');
    process.exit(2);
  }
  const rows = parseRecords(readFileSync(file, 'utf8'));
  const problems = validate(rows);
  const result = judge(rows);
  const last = rows.at(-1);
  if (result.consultRequired && !/利用者へ相談/.test(last.action)) {
    problems.push(`${last.round}回目: 中止の条件に当たる。個別の是正を続けず、扱いに「利用者へ相談」を記録する`);
  }
  for (const problem of problems) console.error(problem);
  const trend = result.counts ? `、手順の版 ${last.version} の構造の指摘 ${result.counts.join('→')}` : '';
  console.log(`設計全体レビュー ${rows.length} 回${trend}、判定: ${result.status}`);
  process.exit(problems.length === 0 ? 0 : 1);
}
