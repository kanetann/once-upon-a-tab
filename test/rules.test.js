import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentKey, DEFAULT_RULES, normalizeDomain, parseDomains, patternError } from '../src/rules.js';

const ID = 'dQw4w9WgXcQ';
const key = (url) => contentKey(url, DEFAULT_RULES);

test('YouTube: 同じ動画の様々なURLが同じキーになる', () => {
  const urls = [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?v=${ID}&pp=ygUJYXN0cmEgNi4z`,
    `https://www.youtube.com/watch?v=${ID}&t=42s`,
    `https://www.youtube.com/watch?v=${ID}&list=PL123&index=3`,
    `https://youtube.com/watch?feature=share&v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=xyz&t=10`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/live/${ID}`,
    `http://www.youtube.com/watch?v=${ID}#comments`,
  ];
  for (const url of urls) assert.equal(key(url), `youtube:${ID}`, url);
});

test('YouTube: 動画以外のページは対象外', () => {
  const urls = [
    'https://www.youtube.com/',
    'https://www.youtube.com/results?search_query=test',
    'https://www.youtube.com/@channel',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/watch?v=short',
    `https://www.youtube.com/watch?v=${ID}xyz`, // 11文字より長いIDは不正
    `https://example.com/watch?v=${ID}`,
    'chrome://newtab/',
    'about:blank',
    'not a url',
    '',
    undefined,
  ];
  for (const url of urls) assert.equal(key(url), null, String(url));
});

test('Amazon: 同じ商品の様々なURLが同じキーになる', () => {
  const A = 'B0CHX1W1XY';
  const urls = [
    `https://www.amazon.co.jp/dp/${A}`,
    `https://www.amazon.co.jp/dp/${A}/ref=sr_1_3?keywords=test&qid=123`,
    `https://www.amazon.co.jp/Apple-iPhone-15/dp/${A}?th=1&psc=1`,
    `https://www.amazon.co.jp/gp/product/${A}/`,
    `https://amazon.co.jp/gp/aw/d/${A}`,
    `https://www.amazon.co.jp/exec/obidos/ASIN/${A}/`,
  ];
  for (const url of urls) assert.equal(key(url), `amazon:amazon.co.jp|${A}`, url);
  // 国が違えば別の商品ページとして扱う
  assert.equal(key(`https://www.amazon.com/dp/${A}`), `amazon:amazon.com|${A}`);
  assert.equal(key(`https://www.amazon.com.au/dp/${A}`), `amazon:amazon.com.au|${A}`);
});

test('Amazon: 商品ページ以外は対象外', () => {
  const urls = [
    'https://www.amazon.co.jp/',
    'https://www.amazon.co.jp/s?k=iphone',
    'https://www.amazon.co.jp/gp/cart/view.html',
    'https://www.amazon.co.jp/dp/short',
    'https://www.notamazon.com/dp/B0CHX1W1XY',
    'https://amazon.example.com/dp/B0CHX1W1XY',
  ];
  for (const url of urls) assert.equal(key(url), null, url);
});

test('正規表現なしのルール: URLが一致すれば同じ（# 以降は無視）', () => {
  const rules = [{ id: 'r', domains: ['rakuten.co.jp'], pattern: '', enabled: true }];
  const k = (u) => contentKey(u, rules);
  assert.equal(k('https://item.rakuten.co.jp/shop/item1/'), 'r:https://item.rakuten.co.jp/shop/item1/');
  assert.equal(k('https://item.rakuten.co.jp/shop/item1/#review'), k('https://item.rakuten.co.jp/shop/item1/'));
  assert.notEqual(k('https://item.rakuten.co.jp/shop/item1/?s=1'), k('https://item.rakuten.co.jp/shop/item1/'));
  assert.equal(k('https://example.com/shop/item1/'), null);
});

test('正規表現ありのルール: キャプチャで比べる（GitHub の例）', () => {
  const rules = [
    { id: 'gh', domains: ['github.com'], pattern: String.raw`(github\.com/[^/]+/[^/]+/(?:issues|pull)/\d+)`, enabled: true },
  ];
  const k = (u) => contentKey(u, rules);
  const base = 'gh:github.com/owner/repo/issues/12';
  assert.equal(k('https://github.com/owner/repo/issues/12'), base);
  assert.equal(k('https://github.com/owner/repo/issues/12#issuecomment-1'), base);
  assert.equal(k('https://github.com/owner/repo/issues/12?notification_referrer_id=x'), base);
  assert.equal(k('https://github.com/owner/repo'), null);
});

test('無効なルール・壊れた正規表現は無視する', () => {
  assert.equal(contentKey(`https://youtu.be/${ID}`, DEFAULT_RULES.map((r) => ({ ...r, enabled: false }))), null);
  const broken = [{ id: 'x', domains: ['example.com'], pattern: '(unclosed', enabled: true }];
  assert.equal(contentKey('https://example.com/a', broken), null);
  assert.ok(patternError('(unclosed'));
  assert.equal(patternError(String.raw`(\d+)`), null);
});

test('ドメイン入力の正規化', () => {
  assert.equal(normalizeDomain('https://www.Rakuten.co.jp/shop?x=1'), 'rakuten.co.jp');
  assert.equal(normalizeDomain('*.github.com'), 'github.com');
  assert.equal(normalizeDomain('localhost'), null);
  assert.equal(normalizeDomain('not a domain'), null);
  assert.deepEqual(parseDomains('a.com, b.co.jp\nhttps://www.a.com/x  bad'), { domains: ['a.com', 'b.co.jp'], invalid: ['bad'] });
});
