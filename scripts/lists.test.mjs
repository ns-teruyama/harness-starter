import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, parseRequirements, requirementsIndex, loadAdrs, adrIndex, build } from './lists.mjs';

function repo(t, { catalog = '# 要件\n', adrs = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-lists-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  fs.mkdirSync(path.join(root, 'docs/requirements'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs/adr'), { recursive: true });
  fs.writeFileSync(path.join(root, config.catalog), catalog);
  for (const [name, content] of Object.entries(adrs)) fs.writeFileSync(path.join(root, config.adrDir, name), content);
  return root;
}
const requirement = (id, { statement = '**一覧を新しい順に並べる**', body = '登録日の降順に並ぶ。', fields = '分類: 表示\n\n設計: [一覧](../design/list.md)\n\n検証: `test/list.test.js`' } = {}) =>
  `### ${id}\n\n${statement}\n\n${body}\n\n${fields}\n`;
const adr = (n, { title = '一覧をファイルに保存する', status = '合意済み', body = '## 背景\n\n事情。\n\n## 判断\n\n内容。\n' } = {}) =>
  `# ADR-${n}: ${title}\n\n- 状態: ${status}\n- 関連: FR-001\n\n${body}`;

test('要件の一覧を、機能要件と非機能要件に分けて ID 順に作る', () => {
  const index = requirementsIndex(parseRequirements([requirement('NFR-001'), requirement('FR-002'), requirement('FR-001')].join('\n')));
  assert.match(index, /\| ID \| 要件 \| 分類 \| 設計 \| 検証 \|\n/);
  assert.match(index, /\| \[FR-001\]\(catalog\.md#fr-001\) \| 一覧を新しい順に並べる \| 表示 \| \[一覧\]\(\.\.\/design\/list\.md\) \| `test\/list\.test\.js` \|/);
  const order = ['## 機能要件', '[FR-001]', '[FR-002]', '## 非機能要件', '[NFR-001]'].map(s => index.indexOf(s));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])));
});

test('設計・検証が決まっていない要件は、一覧の欄を空にして示す', () => {
  const index = requirementsIndex(parseRequirements(requirement('FR-001', { fields: '分類: 表示\n\n設計:\n' })));
  assert.match(index, /\| 一覧を新しい順に並べる \| 表示 \|  \|  \|/);
});

test('廃止した要件は、理由とともに別の節へ載せる', () => {
  const index = requirementsIndex(parseRequirements([requirement('FR-001', { body: '', fields: '廃止: FR-002 で満たすため' }), requirement('FR-002')].join('\n')));
  assert.match(index, /## 廃止\n\n\| ID \| 要件 \| 理由 \|\n.*\n\| \[FR-001\]\(catalog\.md#fr-001\) \| 一覧を新しい順に並べる \| FR-002 で満たすため \|/);
  assert.ok(index.indexOf('[FR-002]') < index.indexOf('## 廃止'));
});

test('コードブロックの中の見本を、要件と数えない', () => {
  assert.deepEqual(parseRequirements(`\`\`\`markdown\n${requirement('FR-001')}\`\`\`\n`), []);
});

test('要件の書式の誤りを、ID を示して拒否する', () => {
  for (const [source, reason] of [
    [requirement('FR-1'), /FR-1/],
    ['### FR-001 一覧\n', /FR-001 一覧/],
    ['## FR-001\n', /FR-001/],
    [requirement('FR-001') + requirement('FR-001'), /ID重複: FR-001/],
    [requirement('FR-001', { statement: '一覧を並べる' }), /要件の一文.*FR-001/],
    [requirement('FR-001', { body: '' }), /受入条件.*FR-001/],
    [requirement('FR-001', { fields: '設計: a\n\n設計: b' }), /設計.*FR-001/],
    [requirement('FR-001', { fields: '廃止:' }), /廃止の理由.*FR-001/],
  ]) assert.throws(() => parseRequirements(source), reason);
});

test('表の区切りを含む要件でも、一覧の列がずれない', () => {
  const index = requirementsIndex(parseRequirements(requirement('FR-001', { statement: '**A | B を選べる**' })));
  assert.ok(index.includes('| A \\| B を選べる |'));
});

test('ADR の一覧を、番号・主題・状態で作り、統合先へリンクする', t => {
  const root = repo(t, { adrs: { 'README.md': '# 書き方\n', '0001-store.md': adr('0001', { status: 'ADR-0002 に統合', body: '' }), '0002-save.md': adr('0002') } });
  const index = adrIndex(loadAdrs(path.join(root, config.adrDir)));
  assert.match(index, /\| 判断 \| 主題 \| 状態 \|\n/);
  assert.match(index, /\| \[ADR-0001\]\(0001-store\.md\) \| 一覧をファイルに保存する \| \[ADR-0002\]\(0002-save\.md\) に統合 \|/);
  assert.match(index, /\| \[ADR-0002\]\(0002-save\.md\) \| 一覧をファイルに保存する \| 合意済み \|/);
});

test('ADR の書式の誤りを拒否する', t => {
  for (const [adrs, reason] of [
    [{ 'store.md': adr('0001') }, /ファイル名.*store\.md/],
    [{ '0001-Store.md': adr('0001') }, /ファイル名.*0001-Store\.md/],
    [{ '0001-store.md': adr('0002') }, /題名.*0001-store\.md/],
    [{ '0001-a.md': adr('0001'), '0001-b.md': adr('0001') }, /番号重複: ADR-0001/],
    [{ '0001-store.md': adr('0001', { status: '決定' }) }, /状態.*0001-store\.md/],
    [{ '0001-store.md': adr('0001', { status: 'ADR-0002 に統合' }) }, /統合先.*0001-store\.md/],
    [{ '0001-store.md': adr('0001', { status: 'ADR-0001 に統合' }) }, /統合先.*0001-store\.md/],
    [{ '0001-store.md': adr('0001', { body: '## 背景\n\n事情。\n\n## 判断\n' }) }, /判断.*0001-store\.md/],
  ]) assert.throws(() => loadAdrs(path.join(repo(t, { adrs }), config.adrDir)), reason);
});

test('一覧が古いと check が失敗し、build で作り直すと通る', t => {
  const root = repo(t);
  build(root);
  build(root, true);
  assert.ok(fs.readFileSync(path.join(root, 'docs/requirements/index.md'), 'utf8').includes('まだ要件はない。'));
  assert.ok(fs.readFileSync(path.join(root, 'docs/adr/index.md'), 'utf8').includes('まだ ADR はない。'));
  fs.writeFileSync(path.join(root, config.catalog), `\ufeff${requirement('FR-001')}`.replaceAll('\n', '\r\n'));
  assert.throws(() => build(root, true), /索引が未更新: index\.md（npm run lists:build/);
  build(root);
  assert.deepEqual(build(root, true), { requirements: 1, adrs: 0 });
});

test('手書きの一覧を上書きしない', t => {
  const root = repo(t, { adrs: { 'index.md': '手書きの内容' } });
  assert.throws(() => build(root), /手書き/);
  assert.equal(fs.readFileSync(path.join(root, 'docs/adr/index.md'), 'utf8'), '手書きの内容');
});
