import assert from 'node:assert/strict';
import { test } from 'node:test';

import { judge, parseRecords, validate } from './review-gate.mjs';

const table = counts =>
  counts
    .map((count, index) => `| ${index + 1} | 2026-12-01 | abc1234 | 1 | ${count} | 0 | 直した |`)
    .join('\n');

test('構造の指摘が0件なら、終了の条件を満たす', () => {
  assert.equal(judge(parseRecords(table([4, 2, 0]))).status, '構造の指摘が0件');
});

test('構造の指摘が減っている間は、続行する', () => {
  const result = judge(parseRecords(table([6, 4, 3])));
  assert.equal(result.status, '続行');
  assert.equal(result.consultRequired, false);
});

test('構造の指摘が2回続けて減らなければ、中止して利用者へ相談する', () => {
  assert.equal(judge(parseRecords(table([3, 4, 5]))).consultRequired, true);
  assert.equal(judge(parseRecords(table([3, 3, 3]))).consultRequired, true);
});

test('5回行っても0件にならなければ、中止して利用者へ相談する', () => {
  assert.equal(judge(parseRecords(table([9, 7, 5, 3, 1]))).consultRequired, true);
});

test('手順の版が変わったら、新しい版の回だけで判定する', () => {
  const rows = parseRecords(
    [table([3, 4, 5]), '| 4 | 2026-12-02 | abc1234 | 2 | 2 | 0 | 直した |'].join('\n'),
  );
  assert.equal(judge(rows).status, '続行');
});

test('回の番号に欠番があれば、形の誤りとして返す', () => {
  const rows = parseRecords('| 1 | 2026-12-01 | abc1234 | 1 | 2 | 0 | 直した |\n| 3 | 2026-12-01 | abc1234 | 1 | 1 | 0 | 直した |');
  assert.match(validate(rows).join('\n'), /連番でない/);
});
