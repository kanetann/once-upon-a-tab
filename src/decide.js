// 重複判定の純粋関数（chrome API に依存しないのでテストしやすい）。

/**
 * 新しく開かれたタブが既存タブと重複しているかを判定する。
 * @param {object} p
 * @param {number} p.tabId        新しく開かれたタブ
 * @param {string} p.key          新しいタブのコンテンツキー
 * @param {number|undefined} p.sourceTabId  リンク元タブ
 * @param {{id:number,key:string|null}[]} p.tabs  現在開いている全タブ
 * @param {Set<number>} p.excluded  閉じる予定のタブ（比較対象から外す）
 * @param {number|null} p.claimedBy  直前に同じキーで開かれた別タブ（同時に複数開いた場合）
 * @returns {number|null} 重複先の既存タブ id。重複でなければ null
 */
export function findDuplicate({ tabId, key, sourceTabId, tabs, excluded, claimedBy }) {
  // リンク元が同じ動画なら「タブ複製」や意図した操作とみなして許可する
  const source = tabs.find((t) => t.id === sourceTabId);
  if (source && source.key === key) return null;

  const alive = (id) => id !== tabId && !excluded.has(id) && tabs.some((t) => t.id === id);

  if (claimedBy != null && alive(claimedBy)) return claimedBy;

  const dup = tabs.find((t) => t.key === key && alive(t.id));
  return dup ? dup.id : null;
}

/**
 * 表示中のタブがリンクから別のページへ移動し、そのページがほかのタブでも開いていたとき、閉じるタブを決める。
 * 今見ているタブを残し、見ても聴いてもいないタブだけを閉じる（表示中・ピン留め・音声再生中は残す）。
 * @param {object} p
 * @param {number} p.tabId     移動したタブ
 * @param {string} p.key       移動先のコンテンツキー
 * @param {{id:number,key:string|null,active?:boolean,pinned?:boolean,audible?:boolean}[]} p.tabs  現在開いている全タブ
 * @param {Set<number>} p.excluded  閉じる予定のタブ（重ねて閉じない）
 * @returns {number[]} 閉じるタブ id
 */
export function findLeftBehind({ tabId, key, tabs, excluded }) {
  return tabs
    .filter((t) => t.id !== tabId && t.key === key && !excluded.has(t.id) && !t.active && !t.pinned && !t.audible)
    .map((t) => t.id);
}

/**
 * すでに開いている重複タブの整理計画。同じキーのタブのうち 1 つを残し、残りを閉じる。
 * 残すタブの優先順: 表示中 > ピン留め > 音声再生中 > 左にあるもの。ピン留めタブは閉じない。
 * @param {{id:number,key:string|null,active?:boolean,pinned?:boolean,audible?:boolean,windowId:number,index:number}[]} tabs
 *   ウィンドウ順・タブ順に並んでいること（chrome.tabs.query の戻り値の順）
 * @returns {{close:number, keep:number}[]} 閉じるタブと、その代わりに残すタブ
 */
export function planCleanup(tabs) {
  const groups = new Map();
  for (const t of tabs) {
    if (!t.key) continue;
    if (!groups.has(t.key)) groups.set(t.key, []);
    groups.get(t.key).push(t);
  }
  const rank = (t) => (t.active ? 0 : t.pinned ? 1 : t.audible ? 2 : 3);
  const plan = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keep = group.reduce((best, t) => (rank(t) < rank(best) ? t : best));
    for (const t of group) {
      if (t.id !== keep.id && !t.pinned) plan.push({ close: t.id, keep: keep.id });
    }
  }
  return plan;
}
