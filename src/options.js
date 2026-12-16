import {
  DEFAULT_RULES,
  hostMatches,
  newRuleId,
  parseDomains,
  patternError,
  ruleKey,
} from './rules.js';
import { getSettings, updateSettings, restoreDefaultRules } from './settings.js';
import { t, applyI18n } from './i18n.js';

const $ = (id) => document.getElementById(id);
const MAX_SHOWN_DOMAINS = 3;
let savedTimer;
/** 編集中のルール id（新規追加なら null） */
let editingId = null;

function flashSaved() {
  $('saved').style.opacity = 1;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => ($('saved').style.opacity = 0), 1200);
}

function el(tag, props = {}, children = []) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function toggle(checked, onChange) {
  const input = el('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return el('label', { className: 'switch' }, [input, el('span')]);
}

async function saveRules(rules) {
  await updateSettings({ rules });
  flashSaved();
  render();
}

// ---- 一覧 -----------------------------------------------------------------

function ruleRow(rule, rules) {
  const shown = rule.domains.slice(0, MAX_SHOWN_DOMAINS).join(', ');
  const more = rule.domains.length - MAX_SHOWN_DOMAINS;
  const name = el('div', { className: 'name' }, [rule.name || rule.domains[0]]);
  if (DEFAULT_RULES.some((d) => d.id === rule.id)) name.append(el('span', { className: 'tag', textContent: t('ruleBuiltin') }));
  const info = el('div', { className: 'info' }, [
    name,
    el('div', { className: 'muted', textContent: more > 0 ? `${shown} ${t('ruleMoreDomains', more)}` : shown }),
    rule.pattern
      ? el('code', { textContent: rule.pattern, title: rule.pattern })
      : el('div', { className: 'muted', textContent: t('ruleExactMatch') }),
  ]);

  const edit = el('button', { textContent: t('ruleEdit') });
  edit.addEventListener('click', () => openForm(rule));
  const del = el('button', { textContent: t('ruleDelete') });
  del.addEventListener('click', async () => {
    if (!confirm(t('ruleDeleteConfirm', rule.name || rule.domains[0]))) return;
    const rest = rules.filter((r) => r.id !== rule.id);
    if (editingId === rule.id) closeForm();
    await saveRules(rest);
  });
  const sw = toggle(rule.enabled, (v) => saveRules(rules.map((r) => (r.id === rule.id ? { ...r, enabled: v } : r))));

  return el('div', { className: 'row rule' }, [info, el('div', { className: 'actions' }, [edit, del, sw])]);
}

// ---- 追加・編集フォーム ------------------------------------------------------

function openForm(rule = null) {
  editingId = rule?.id ?? null;
  $('formTitle').textContent = t(rule ? 'formEditTitle' : 'formAddTitle');
  $('fName').value = rule?.name ?? '';
  $('fDomains').value = rule?.domains.join('\n') ?? '';
  $('fPattern').value = rule?.pattern ?? '';
  $('fAdvanced').open = !!rule?.pattern;
  $('fTest').value = '';
  $('formError').textContent = '';
  $('form').hidden = false;
  $('addRule').hidden = true;
  updateTest();
  $('form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  (rule ? $('fName') : $('fDomains')).focus();
}

function closeForm() {
  editingId = null;
  $('form').hidden = true;
  $('addRule').hidden = false;
}

function readForm() {
  const { domains, invalid } = parseDomains($('fDomains').value);
  const pattern = $('fPattern').value.trim();
  const name = $('fName').value.trim();
  let error = null;
  if (invalid.length) error = t('formErrInvalidDomain', invalid.join(', '));
  else if (!domains.length) error = t('formErrDomains');
  else if (patternError(pattern)) error = t('formErrPattern', patternError(pattern));
  return { rule: { id: editingId ?? newRuleId(), name, domains, pattern, enabled: true }, error };
}

function updateTest() {
  const out = $('testResult');
  out.className = '';
  out.textContent = '';
  const { rule } = readForm();
  const url = $('fTest').value.trim();
  if (!url) return;
  if (patternError(rule.pattern)) return;
  let u;
  try {
    u = new URL(url);
  } catch {
    return;
  }
  if (!hostMatches(u.hostname, rule.domains)) {
    out.textContent = t('formTestOtherDomain');
    return;
  }
  const key = ruleKey(rule, u);
  if (key) {
    out.className = 'ok';
    out.textContent = t('formTestMatch', key.slice(rule.id.length + 1));
  } else {
    out.textContent = t('formTestNoMatch');
  }
}

for (const id of ['fDomains', 'fPattern', 'fTest']) $(id).addEventListener('input', updateTest);

$('addRule').addEventListener('click', () => openForm());
$('cancel').addEventListener('click', closeForm);

$('save').addEventListener('click', async () => {
  const { rule, error } = readForm();
  $('formError').textContent = error ?? '';
  if (error) return;

  const { rules } = await getSettings();
  const prev = rules.find((r) => r.id === rule.id);
  const next = prev
    ? rules.map((r) => (r.id === rule.id ? { ...prev, ...rule, enabled: prev.enabled } : r))
    : [...rules, rule];
  closeForm();
  await saveRules(next);
});

$('restore').addEventListener('click', async () => {
  if (!confirm(t('ruleRestoreConfirm'))) return;
  const { rules } = await getSettings();
  await saveRules(restoreDefaultRules(rules));
});

// ---- 全体 -----------------------------------------------------------------

function bindToggle(id, settings) {
  const input = $(id);
  input.checked = settings[id];
  input.onchange = async () => {
    await updateSettings({ [id]: input.checked });
    flashSaved();
  };
}

async function render() {
  const settings = await getSettings();
  const list = $('rules');
  list.replaceChildren(...settings.rules.map((r) => ruleRow(r, settings.rules)));
  bindToggle('focusExisting', settings);
}

applyI18n();
document.title = t('optionsTitle');
render();
