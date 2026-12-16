// サイトごとの判定ルール。
// ルール = 対象ドメイン + 正規表現（省略可）。
//   - 正規表現あり: URL に当てはめ、キャプチャ（なければ一致部分全体）が同じなら同じページ
//   - 正規表現なし: URL が一致すれば同じページ（# 以降は無視）
// どちらも、ルールのドメイン（サブドメインを含む）のページだけが対象。
// タブの URL は tabs 権限で読めるので、サイトごとのアクセス権限は要らない。

export const DEFAULT_RULES = [
  {
    id: 'youtube',
    name: 'YouTube',
    domains: ['youtube.com', 'youtu.be'],
    // watch?v=ID / youtu.be/ID / shorts/ID / live/ID。t= pp= list= などは無視される
    pattern: String.raw`(?:[?&]v=|youtu\.be/|/shorts/|/live/)([\w-]{11})(?![\w-])`,
    enabled: true,
    builtin: true,
  },
  {
    id: 'amazon',
    name: 'Amazon',
    domains: [
      'amazon.co.jp',
      'amazon.com',
      'amazon.co.uk',
      'amazon.de',
      'amazon.fr',
      'amazon.it',
      'amazon.es',
      'amazon.ca',
      'amazon.com.au',
      'amazon.com.mx',
      'amazon.com.br',
      'amazon.in',
      'amazon.nl',
    ],
    // /dp/ASIN, /{商品名}/dp/ASIN, /gp/product/ASIN, /gp/aw/d/ASIN。国（ドメイン）ごとに別の商品として扱う
    pattern: String.raw`(amazon\.[a-z.]+)/(?:[^?#]*/)?(?:dp|gp/product|gp/aw/d|exec/obidos/ASIN)/([A-Z0-9]{10})(?![A-Z0-9])`,
    enabled: true,
    builtin: true,
  },
];

/** 入力されたドメインを揃える（https:// やパス、先頭の www. を外す）。不正なら null */
export function normalizeDomain(input) {
  let s = String(input || '').trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/^\*\./, '').replace(/^www\./, '');
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(s) ? s : null;
}

/** "a.com, b.com\nc.com" → ['a.com', 'b.com', 'c.com']。不正なものは invalid に入る */
export function parseDomains(text) {
  const domains = [];
  const invalid = [];
  for (const part of String(text || '').split(/[\s,、]+/)) {
    if (!part) continue;
    const d = normalizeDomain(part);
    if (d) {
      if (!domains.includes(d)) domains.push(d);
    } else invalid.push(part);
  }
  return { domains, invalid };
}

const regexCache = new Map();
/** 正規表現をコンパイルする。不正なら Error を投げる */
export function compilePattern(pattern) {
  if (!regexCache.has(pattern)) regexCache.set(pattern, new RegExp(pattern));
  return regexCache.get(pattern);
}

export function patternError(pattern) {
  if (!pattern) return null;
  try {
    compilePattern(pattern);
    return null;
  } catch (e) {
    return e.message;
  }
}

export function hostMatches(host, domains) {
  const h = host.replace(/^www\./, '');
  return domains.some((d) => h === d || h.endsWith(`.${d}`));
}

/** 1つのルールで URL を判定する。対象外なら null */
export function ruleKey(rule, u) {
  if (!hostMatches(u.hostname, rule.domains)) return null;
  if (!rule.pattern) {
    const href = u.href.replace(/#.*$/, '');
    return `${rule.id}:${href}`;
  }
  let re;
  try {
    re = compilePattern(rule.pattern);
  } catch {
    return null;
  }
  const m = re.exec(u.href);
  if (!m) return null;
  const parts = m.length > 1 ? m.slice(1).filter((x) => x !== undefined) : [m[0]];
  return `${rule.id}:${parts.join('|')}`;
}

/** URL 文字列からコンテンツキーを返す。どのルールにも当たらなければ null */
export function contentKey(url, rules) {
  if (!url) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const key = ruleKey(rule, u);
    if (key) return key;
  }
  return null;
}

export function newRuleId() {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
