import { contentKey } from './rules.js';
import { getSettings, withDefaults, isActive } from './settings.js';
import { findDuplicate, planCleanup } from './decide.js';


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

// 設定はメモリに持っておき、変更されたら更新する（判定を同期的に始めるため）
let settings = null;
const ready = getSettings().then((s) => (settings = s));

// ---- 新しいタブの検知 ----------------------------------------------------
// onCreatedNavigationTarget はリンクの中クリック / Cmd(Ctrl)+クリック / target=_blank /
// window.open で開かれたタブでのみ発火する。アドレスバー入力・タブ複製・
// ブックマーク・セッション復元では発火しないので、それらは自然に許可される。

chrome.webNavigation.onCreatedNavigationTarget.addListener((d) => {
  fresh.set(d.tabId, { sourceTabId: d.sourceTabId, createdAt: Date.now() });
  evaluate(d.tabId, d.url);
});

chrome.webNavigation.onBeforeNavigate.addListener((d) => {
  if (d.frameId === 0) evaluate(d.tabId, d.url);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  fresh.delete(tabId);
  blocked.delete(tabId);
  for (const [key, c] of claims) if (c.tabId === tabId) claims.delete(key);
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
    console.warn('[once-upon-a-tab]', e);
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
  }
  if (area === 'session' && changes.unseen) updateBadge();
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === PAUSE_ALARM) updateBadge();
});

chrome.runtime.onInstalled.addListener(() => {
  updateBadge();
  syncPauseAlarm();
});
chrome.runtime.onStartup.addListener(() => {
  updateBadge();
  syncPauseAlarm();
});
