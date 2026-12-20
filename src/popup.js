import { getSettings, updateSettings, isActive } from './settings.js';
import { contentKey } from './rules.js';
import { t, applyI18n } from './i18n.js';

const PAUSE_MINUTES = 30;
const TITLE_MAX = 32;
const $ = (id) => document.getElementById(id);

/** 末尾のサイト名（" - YouTube" など）を外し、長いタイトルは TITLE_MAX 文字で切る */
function shortTitle(title) {
  const s = title.replace(/\s*[-|:]\s*(YouTube|Amazon[^\s]*)\s*$/i, '');
  const chars = [...s]; // 絵文字などを途中で切らないよう文字単位で数える
  return chars.length > TITLE_MAX ? `${chars.slice(0, TITLE_MAX).join('')}…` : s;
}

function fmtTime(ms) {
  return new Date(ms).toLocaleTimeString(chrome.i18n.getUILanguage(), { hour: '2-digit', minute: '2-digit' });
}

/**
 * 開いているタブを、ページごとに1つずつ引けるようにする。対象サイト外のページは URL で比べる。
 * 同じページが複数あれば、このウィンドウのタブを優先する。
 */
async function openTabsByPage(rules) {
  const pageOf = (url) => contentKey(url, rules) ?? url;
  const [all, win] = await Promise.all([chrome.tabs.query({}), chrome.windows.getCurrent()]);
  const byPage = new Map();
  for (const tab of all.sort((a, b) => (b.windowId === win.id) - (a.windowId === win.id))) {
    const page = pageOf(tab.pendingUrl || tab.url);
    if (!byPage.has(page)) byPage.set(page, tab);
  }
  return { byPage, pageOf };
}

/** スキップ履歴のページへ移動する。まだ開いていればそのタブへ切り替え、なければ新しく開く */
async function openSkipped(item, rules) {
  const { skipped = [] } = await chrome.storage.session.get('skipped');
  await chrome.storage.session.set({ skipped: skipped.filter((s) => !(s.at === item.at && s.url === item.url)) });
  const { byPage, pageOf } = await openTabsByPage(rules);
  const tab = byPage.get(pageOf(item.url));
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: item.url });
  }
}

async function renderCleanup() {
  const n = await chrome.runtime.sendMessage({ type: 'countDuplicates' });
  $('cleanup').disabled = !n;
  $('cleanup').textContent = n ? t('popupCleanup', n) : t('popupNoDuplicates');
}

async function render() {
  const settings = await getSettings();
  const paused = settings.enabled && settings.pauseUntil > Date.now();
  $('enabled').checked = settings.enabled;

  if (!settings.enabled) {
    $('status').textContent = t('popupStatusDisabled');
    $('pause').hidden = true;
  } else if (paused) {
    $('status').textContent = t('popupStatusPaused', fmtTime(settings.pauseUntil));
    $('pause').hidden = false;
    $('pause').textContent = t('popupResume');
  } else {
    $('status').textContent = t('popupStatusActive');
    $('pause').hidden = false;
    $('pause').textContent = t('popupPause', PAUSE_MINUTES);
  }

  const { skipped = [] } = await chrome.storage.session.get('skipped');
  const { byPage, pageOf } = await openTabsByPage(settings.rules);
  const list = $('list');
  list.replaceChildren();
  for (const item of skipped) {
    const li = document.createElement('li');
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = shortTitle(item.title);
    title.title = `${item.title}\n${item.url}`;
    const time = document.createElement('span');
    time.className = 'muted';
    time.textContent = fmtTime(item.at);
    const open = document.createElement('button');
    const isOpen = byPage.has(pageOf(item.url));
    open.textContent = t(isOpen ? 'popupShow' : 'popupOpen');
    open.title = t(isOpen ? 'popupShowTitle' : 'popupOpenTitle');
    open.addEventListener('click', async () => {
      await openSkipped(item, settings.rules);
      render();
    });
    li.append(title, time, open);
    list.append(li);
  }
  $('empty').hidden = skipped.length > 0;

  const { total = 0 } = await chrome.storage.local.get('total');
  $('total').textContent = t('popupTotal', total);

  // ポップアップを開いたらバッジの未読数をリセット
  if (isActive(settings)) await chrome.storage.session.set({ unseen: 0 });
}

$('enabled').addEventListener('change', async (e) => {
  await updateSettings({ enabled: e.target.checked, pauseUntil: 0 });
  render();
});

$('pause').addEventListener('click', async () => {
  const settings = await getSettings();
  const paused = settings.pauseUntil > Date.now();
  await updateSettings({ pauseUntil: paused ? 0 : Date.now() + PAUSE_MINUTES * 60_000 });
  render();
});

$('cleanup').addEventListener('click', async () => {
  $('cleanup').disabled = true;
  const n = await chrome.runtime.sendMessage({ type: 'cleanup' });
  $('cleanupNote').hidden = !n;
  if (n) $('cleanupNote').textContent = t('popupCleanupDone', n);
  render();
  renderCleanup();
});

$('options').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

applyI18n();
render();
renderCleanup();
