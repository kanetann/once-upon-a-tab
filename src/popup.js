import { getSettings, updateSettings, isActive } from './settings.js';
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
  const list = $('list');
  list.replaceChildren();
  for (const [i, item] of skipped.entries()) {
    const li = document.createElement('li');
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = shortTitle(item.title);
    title.title = `${item.title}\n${item.url}`;
    const time = document.createElement('span');
    time.className = 'muted';
    time.textContent = fmtTime(item.at);
    const open = document.createElement('button');
    open.textContent = t('popupOpen');
    open.title = t('popupOpenTitle');
    open.addEventListener('click', async () => {
      skipped.splice(i, 1);
      await chrome.storage.session.set({ skipped });
      await chrome.tabs.create({ url: item.url });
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
