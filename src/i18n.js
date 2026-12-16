/** chrome.i18n の短縮 */
export const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;

/** data-i18n="key" を持つ要素の textContent（data-i18n-attr があればその属性）を置き換える */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const msg = t(el.dataset.i18n);
    if (el.dataset.i18nAttr) el.setAttribute(el.dataset.i18nAttr, msg);
    else el.textContent = msg;
  });
  document.documentElement.lang = chrome.i18n.getUILanguage();
}
