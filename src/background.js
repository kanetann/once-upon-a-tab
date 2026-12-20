import { contentKey } from './rules.js';
import { getSettings, withDefaults, isActive } from './settings.js';
import { findDuplicate, findLeftBehind, planCleanup } from './decide.js';


// リンクから新しいタブが開かれてから、この時間内に対象URLへ到達したら判定する
// （Google 検索結果や amzn.to などのリダイレクト経由で少し遅れて着くケースのため）
const FRESH_WINDOW_MS = 15_000;
const MAX_SKIPPED = 30;
const PAUSE_ALARM = 'pause-end';

/** リンクから開かれた直後のタブ: tabId -> { sourceTabId, createdAt } */
const fresh = new Map();
/** 閉じる予定のタブ */
const blocked = new Set();
/** 同時に複数開かれたときの先着: key -> { tabId, at } */
const claims = new Map();
/** リンクから開かれたタブの作成時刻: tabId -> createdAt（この間の移動は新しいタブ側の判定に任せる） */
const linkOpened = new Map();
/** 作られたばかりで、まだ最初のページを読み込んでいないタブ */
const newTabs = new Set();

const warn = (e) => console.warn('[once-upon-a-tab]', e);

// 設定はメモリに持っておき、変更されたら更新する（判定を同期的に始めるため）
let settings = null;
const ready = getSettings().then((s) => (settings = s));

// ---- 新しいタブの検知 ----------------------------------------------------
// onCreatedNavigationTarget はリンクの中クリック / Cmd(Ctrl)+クリック / target=_blank /
// window.open で開かれたタブでのみ発火する。アドレスバー入力・タブ複製・
// ブックマーク・セッション復元では発火しないので、それらは自然に許可される。

chrome.webNavigation.onCreatedNavigationTarget.addListener((d) => {
  fresh.set(d.tabId, { sourceTabId: d.sourceTabId, createdAt: Date.now() });
  linkOpened.set(d.tabId, Date.now());
  evaluate(d.tabId, d.url);
});

chrome.webNavigation.onBeforeNavigate.addListener((d) => {
  if (d.frameId === 0) evaluate(d.tabId, d.url);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  fresh.delete(tabId);
  blocked.delete(tabId);
  linkOpened.delete(tabId);
  newTabs.delete(tabId);
  for (const [key, c] of claims) if (c.tabId === tabId) claims.delete(key);
  keysReady.then(() => setTabKey(tabId, null));
});

async function evaluate(tabId, url) {
  if (!settings) await ready;
  // ここから await までは同期処理。二重判定や同時オープンの競合を防ぐため、この間に状態を確定する
  const entry = fresh.get(tabId);
  if (!entry) return;
  const now = Date.now();
  if (now - entry.createdAt > FRESH_WINDOW_MS) {
    fresh.delete(tabId);
    return;
  }
  const key = contentKey(url, settings.rules);
  if (!key) return; // まだ対象URLに着いていない（リダイレクト途中など）

  fresh.delete(tabId);
  const claim = claims.get(key);
  let claimedBy = null;
  if (claim && claim.tabId !== tabId && now - claim.at < FRESH_WINDOW_MS && !blocked.has(claim.tabId)) {
    claimedBy = claim.tabId;
    blocked.add(tabId); // 仮押さえ（設定で無効なら後で解除）
  } else {
    claims.set(key, { tabId, at: now });
  }

  handle({ tabId, url, key, entry, claimedBy }).catch((e) => {
    blocked.delete(tabId);
    warn(e);
  });
}

async function handle({ tabId, url, key, entry, claimedBy }) {
  if (!isActive(settings)) {
    blocked.delete(tabId);
    return;
  }

  const all = await chrome.tabs.query({});
  const tabs = all.map((t) => ({ id: t.id, key: contentKey(t.pendingUrl || t.url, settings.rules) }));
  const excluded = new Set(blocked);
  excluded.delete(claimedBy);
  const existingId = findDuplicate({
    tabId,
    key,
    sourceTabId: entry.sourceTabId,
    tabs,
    excluded,
    claimedBy,
  });

  if (existingId == null) {
    blocked.delete(tabId);
    return;
  }

  blocked.add(tabId);
  const newTab = all.find((t) => t.id === tabId);
  const existing = all.find((t) => t.id === existingId);
  if (!newTab || !existing) return;

  // 前面で開こうとした場合だけ既存タブへ切り替える。裏で開いた場合はフォーカスを奪わない
  const switched = newTab.active && settings.focusExisting;
  if (switched) await focusTab(existing);
  await chrome.tabs.remove(tabId);
  await recordSkipped([{ url, title: existing.title || url }]);
}

async function focusTab(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

// ---- 同じタブの中での移動 ---------------------------------------------------
// 表示中のタブでリンクをクリックして、ほかのタブで開いているページへ移動したら、ほかのタブを閉じる
// （今見ているタブを残す）。アドレスバー入力・戻る/進む・再読み込み（セッション復元と
// 閉じたタブの復元を含む）は transitionType が link にならないので対象外。
// YouTube はページを読み直さずに URL だけ変えるので onHistoryStateUpdated も見る。

/**
 * 各タブが今いるページのキー: tabId -> key（対象外のページなら持たない）。
 * 移動の前後でページが変わったかを見るため。service worker は止まるとメモリを失うので
 * storage.session にも書く（ブラウザを終了すると消える）。
 */
let tabKeys = new Map();
const keysReady = chrome.storage.session.get('tabKeys').then(({ tabKeys: saved = {} }) => {
  tabKeys = new Map(Object.entries(saved).map(([id, key]) => [Number(id), key]));
});

function setTabKey(tabId, key) {
  if ((tabKeys.get(tabId) ?? null) === key) return;
  if (key) tabKeys.set(tabId, key);
  else tabKeys.delete(tabId);
  saveTabKeys();
}

function saveTabKeys() {
  return chrome.storage.session.set({ tabKeys: Object.fromEntries(tabKeys) }).catch(warn);
}

/** 開いているタブのキーを記録し直す（インストール・更新・ブラウザ起動・設定変更のとき） */
async function seedTabKeys() {
  if (!settings) await ready;
  await keysReady;
  const all = await chrome.tabs.query({});
  tabKeys = new Map();
  for (const t of all) {
    const key = contentKey(t.url, settings.rules);
    if (key) tabKeys.set(t.id, key);
  }
  await saveTabKeys();
}

chrome.tabs.onCreated.addListener((tab) => newTabs.add(tab.id));

chrome.webNavigation.onCommitted.addListener((d) => {
  if (d.frameId === 0) pageChanged(d).catch(warn);
});

chrome.webNavigation.onHistoryStateUpdated.addListener((d) => {
  if (d.frameId === 0) pageChanged(d).catch(warn);
});

async function pageChanged({ tabId, url, transitionType, transitionQualifiers = [] }) {
  if (!settings) await ready;
  await keysReady;
  // ここから await までは同期処理。同じタブで続けて移動しても、前後のページを取り違えない
  const key = contentKey(url, settings.rules);
  const prev = tabKeys.get(tabId) ?? null;
  setTabKey(tabId, key);
  // 新しいタブの最初のページは「移動」ではない（タブの複製や、拡張・ポップアップから開いたタブなど）
  if (newTabs.delete(tabId)) return;
  if (!key || key === prev) return; // 同じ動画の中での移動（再生位置の変更など）は対象外
  if (transitionType !== 'link' || transitionQualifiers.includes('forward_back')) return;
  const openedAt = linkOpened.get(tabId);
  if (openedAt != null && Date.now() - openedAt < FRESH_WINDOW_MS) return;
  if (blocked.has(tabId) || !isActive(settings)) return;

  const all = await chrome.tabs.query({});
  const tabs = all.map((t) => ({ ...t, key: contentKey(t.pendingUrl || t.url, settings.rules) }));
  const self = tabs.find((t) => t.id === tabId);
  // 裏のタブでの移動（自動再生など）では閉じない。待っている間にさらに移動していたら何もしない
  if (!self?.active || self.key !== key) return;
  const close = findLeftBehind({ tabId, key, tabs, excluded: blocked });
  if (close.length === 0) return;

  for (const id of close) blocked.add(id);
  await chrome.tabs.remove(close);
  await recordSkipped(
    close.map((id) => {
      const t = tabs.find((x) => x.id === id);
      return { url: t.url, title: t.title || t.url };
    }),
  );
}

// ---- 既存の重複タブの整理 -------------------------------------------------

async function cleanupPlan() {
  if (!settings) await ready;
  const all = await chrome.tabs.query({});
  const tabs = all.map((t) => ({ ...t, key: contentKey(t.pendingUrl || t.url, settings.rules) }));
  return { plan: planCleanup(tabs), all };
}

async function cleanup() {
  const { plan, all } = await cleanupPlan();
  if (plan.length === 0) return 0;
  const byId = new Map(all.map((t) => [t.id, t]));
  await chrome.tabs.remove(plan.map((p) => p.close));
  await recordSkipped(
    plan.map((p) => {
      const t = byId.get(p.close);
      return { url: t.url, title: t.title || t.url };
    }),
    { countAsUnseen: false },
  );
  return plan.length;
}

// ---- メッセージ（popup から） ---------------------------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'countDuplicates') {
    cleanupPlan().then(({ plan }) => sendResponse(plan.length));
    return true;
  }
  if (msg?.type === 'cleanup') {
    cleanup().then(sendResponse);
    return true;
  }
  return false;
});

// ---- スキップ履歴とバッジ -------------------------------------------------

async function recordSkipped(items, { countAsUnseen = true } = {}) {
  const { skipped = [], unseen = 0 } = await chrome.storage.session.get(['skipped', 'unseen']);
  const { total = 0 } = await chrome.storage.local.get('total');
  const now = Date.now();
  const next = [...items.map((it) => ({ ...it, at: now })), ...skipped].slice(0, MAX_SKIPPED);
  await chrome.storage.session.set({ skipped: next, unseen: unseen + (countAsUnseen ? items.length : 0) });
  await chrome.storage.local.set({ total: total + items.length });
}

async function updateBadge() {
  if (!settings) await ready;
  if (!isActive(settings)) {
    await chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
    await chrome.action.setBadgeText({ text: 'OFF' });
    return;
  }
  const { unseen = 0 } = await chrome.storage.session.get('unseen');
  await chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  await chrome.action.setBadgeText({ text: badgeText(unseen) });
}

/** バッジは2桁まで。99 の次は 1 に戻る（開きっぱなしでも表示が崩れないように） */
function badgeText(n) {
  return n > 0 ? String(((n - 1) % 99) + 1) : '';
}

async function syncPauseAlarm() {
  if (!settings) await ready;
  await chrome.alarms.clear(PAUSE_ALARM);
  if (settings.enabled && settings.pauseUntil > Date.now()) {
    await chrome.alarms.create(PAUSE_ALARM, { when: settings.pauseUntil });
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.settings) {
    settings = withDefaults(changes.settings.newValue);
    updateBadge();
    syncPauseAlarm();
    seedTabKeys().catch(warn); // ルールが変わるとキーも変わる
  }
  if (area === 'session' && changes.unseen) updateBadge();
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === PAUSE_ALARM) updateBadge();
});

chrome.runtime.onInstalled.addListener(() => {
  updateBadge();
  syncPauseAlarm();
  seedTabKeys().catch(warn);
});
chrome.runtime.onStartup.addListener(() => {
  updateBadge();
  syncPauseAlarm();
  seedTabKeys().catch(warn);
});
