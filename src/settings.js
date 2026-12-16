import { DEFAULT_RULES } from './rules.js';

export const DEFAULT_SETTINGS = {
  enabled: true,
  pauseUntil: 0,
  // 前面で開こうとしたときは既存タブへ切り替える
  focusExisting: true,
  rules: DEFAULT_RULES,
};

export function withDefaults(settings) {
  return { ...DEFAULT_SETTINGS, ...settings, rules: settings?.rules ?? DEFAULT_RULES };
}

export async function getSettings() {
  const { settings } = await chrome.storage.sync.get('settings');
  return withDefaults(settings);
}

export async function updateSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  delete next.sites; // 旧バージョンの設定
  delete next.showToast;
  delete next.showNotification;
  await chrome.storage.sync.set({ settings: next });
  return next;
}

/** 初期ルールを元に戻す（追加したルールはそのまま） */
export function restoreDefaultRules(rules) {
  const custom = rules.filter((r) => !DEFAULT_RULES.some((d) => d.id === r.id));
  return [...DEFAULT_RULES, ...custom];
}

export function isActive(settings, now = Date.now()) {
  return settings.enabled && settings.pauseUntil <= now;
}
