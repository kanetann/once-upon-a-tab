import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicate, findLeftBehind, planCleanup } from '../src/decide.js';

test('整理: 同じキーは1つだけ残し、優先順位に従う', () => {
  const t = (id, key, extra = {}) => ({ id, key, windowId: 1, index: id, ...extra });
  const plan = planCleanup([
    t(1, 'a'),
    t(2, 'a', { active: true }), // 表示中を残す
    t(3, 'a'),
    t(4, 'b'),
    t(5, 'b', { audible: true }), // 再生中を残す
    t(6, 'c'),
    t(7, 'c'), // 左の 6 を残す
    t(8, 'd', { pinned: true }),
    t(9, 'd', { pinned: true }), // ピン留め同士はどちらも閉じない
    t(10, null),
    t(11, null),
    t(12, 'e'),
  ]);
  assert.deepEqual(plan, [
    { close: 1, keep: 2 },
    { close: 3, keep: 2 },
    { close: 4, keep: 5 },
    { close: 7, keep: 6 },
  ]);
});

const K = 'youtube:aaaaaaaaaaa';
const base = { tabId: 10, key: K, sourceTabId: 1, excluded: new Set(), claimedBy: null };

test('既に開いているタブがあれば重複', () => {
  const tabs = [
    { id: 1, key: null },
    { id: 2, key: K },
    { id: 10, key: K },
  ];
  assert.equal(findDuplicate({ ...base, tabs }), 2);
});

test('重複がなければ null', () => {
  const tabs = [
    { id: 1, key: null },
    { id: 2, key: 'youtube:bbbbbbbbbbb' },
    { id: 10, key: K },
  ];
  assert.equal(findDuplicate({ ...base, tabs }), null);
});

test('リンク元が同じ動画なら意図した操作として許可', () => {
  const tabs = [
    { id: 1, key: K },
    { id: 10, key: K },
  ];
  assert.equal(findDuplicate({ ...base, tabs }), null);
});

test('閉じる予定のタブは比較対象にしない', () => {
  const tabs = [
    { id: 1, key: null },
    { id: 2, key: K },
    { id: 10, key: K },
  ];
  assert.equal(findDuplicate({ ...base, tabs, excluded: new Set([2]) }), null);
});

test('同時に開かれた場合は先着タブを残す', () => {
  // タブ11が先着、タブ10は後から。両方まだ読み込み中
  const tabs = [
    { id: 1, key: null },
    { id: 10, key: K },
    { id: 11, key: K },
  ];
  assert.equal(findDuplicate({ ...base, tabs, claimedBy: 11 }), 11);
  // 先着側(11)から見ると、後着の10は閉じる予定なので重複なし
  assert.equal(findDuplicate({ ...base, tabId: 11, tabs, excluded: new Set([10]) }), null);
});

test('先着タブが既に閉じられていれば claim は無視', () => {
  const tabs = [
    { id: 1, key: null },
    { id: 10, key: K },
  ];
  assert.equal(findDuplicate({ ...base, tabs, claimedBy: 11 }), null);
});

test('同じタブで移動: ほかのタブの同じページを閉じる。見ても聴いてもいないタブだけ', () => {
  const tabs = [
    { id: 10, key: K, active: true }, // 移動したタブ（残す）
    { id: 2, key: K },
    { id: 3, key: K, active: true }, // 別ウィンドウで表示中
    { id: 4, key: K, pinned: true },
    { id: 5, key: K, audible: true },
    { id: 6, key: K }, // 閉じる予定
    { id: 7, key: 'youtube:bbbbbbbbbbb' },
    { id: 8, key: null },
  ];
  assert.deepEqual(findLeftBehind({ tabId: 10, key: K, tabs, excluded: new Set([6]) }), [2]);
});

test('同じタブで移動: ほかに同じページがなければ何も閉じない', () => {
  const tabs = [
    { id: 10, key: K, active: true },
    { id: 7, key: 'youtube:bbbbbbbbbbb' },
  ];
  assert.deepEqual(findLeftBehind({ tabId: 10, key: K, tabs, excluded: new Set() }), []);
});
