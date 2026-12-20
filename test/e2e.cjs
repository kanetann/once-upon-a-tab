// Chromium に拡張を読み込み、実際のタブ操作で動作を確かめる。
// 対象サイトへの通信はすべて偽ページで応答するので、ネットワークには出ない。
//   npm i && npm run test:e2e
const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');

const EXT = path.resolve(__dirname, '..');
const X = 'aaaaaaaaaaa', Y = 'bbbbbbbbbbb', Z = 'ccccccccccc';
const ASIN = 'B0CHX1W1XY';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  if (!ok) fails++;
};

const LINKS = `
  <a id="x" href="https://www.youtube.com/watch?v=${X}&t=5s">X</a>
  <a id="xshort" href="https://youtu.be/${X}?si=1">X short</a>
  <a id="xs" href="https://www.youtube.com/shorts/${X}">X shorts</a>
  <a id="y" href="https://www.youtube.com/watch?v=${Y}">Y</a>
  <a id="z1" href="https://www.youtube.com/watch?v=${Z}">Z1</a>
  <a id="z2" href="https://www.youtube.com/watch?v=${Z}&list=L">Z2</a>
  <a id="blank" target="_blank" href="https://www.youtube.com/watch?v=${X}">X blank</a>
  <a id="amz" href="https://www.amazon.co.jp/Some-Product/dp/${ASIN}/ref=sr_1_1">AMZ</a>
  <a id="shop" href="https://shop.example.com/item/42?color=red">SHOP</a>
  <a id="spa" href="https://www.youtube.com/watch?v=${Z}" onclick="history.pushState({}, '', this.href); return false;">Z spa</a>`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ouat-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    headless: true,
    locale: 'ja-JP',
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--lang=ja'],
  });
  await ctx.route(/youtube\.com|youtu\.be|amazon\.co\.jp|shop\.example\.com/, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<title>${route.request().url()}</title>${LINKS}`,
    }),
  );

  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const extId = new URL(sw.url()).host;
  await sleep(500);
  const urls = () => ctx.pages().map((p) => p.url()).filter((u) => /youtu|amazon|shop\.example/.test(u));
  const count = (id) => urls().filter((u) => u.includes(id)).length;

  const first = ctx.pages()[0] || (await ctx.newPage());
  await first.goto(`https://www.youtube.com/watch?v=${X}`);
  const search = await ctx.newPage();
  await search.goto('https://www.youtube.com/results?search_query=test');
  await sleep(500);

  // 1. 中クリックで既存の動画 → スキップ
  await search.click('#x', { button: 'middle' });
  await sleep(1200);
  check('中クリック: 既に開いている動画はスキップ', count(X) === 1, JSON.stringify(urls()));

  // 2. 未オープン動画 → 開く
  await search.click('#y', { button: 'middle' });
  await sleep(1200);
  check('中クリック: 新しい動画は開く', count(Y) === 1);

  // 3. 短縮URL / ショートでも同一判定
  await search.click('#xshort', { modifiers: ['Meta'] });
  await search.click('#xs', { button: 'middle' });
  await sleep(1200);
  check('youtu.be / shorts も同じ動画として判定', count(X) === 1, JSON.stringify(urls()));

  // 4. target=_blank（前面で開く）→ 閉じて既存タブへ切替
  await search.click('#blank');
  await sleep(1200);
  const active = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.url);
  check('target=_blank: 閉じて既存タブに切替', count(X) === 1 && active.includes(X), active);

  // 5. 同時に同じ動画を2つ開く → 1つだけ残る
  await search.bringToFront();
  // 並列に click すると Playwright が2回目を捨てるので、待たずに連続でクリックする
  await search.click('#z1', { button: 'middle' });
  await search.click('#z2', { button: 'middle' });
  await sleep(1500);
  check('同時オープン: 1つだけ残る', count(Z) === 1, JSON.stringify(urls()));

  // 6. Amazon 商品ページ
  await search.click('#amz', { button: 'middle' });
  await sleep(1000);
  await search.click('#amz', { button: 'middle' });
  await sleep(1200);
  check('Amazon: 同じ商品は2つ目をスキップ', count(ASIN) === 1, JSON.stringify(urls()));

  // 6b. 設定画面からサイトを追加（正規表現なし＝URL一致）→ そのサイトでも重複をスキップ
  const errors = [];
  const opt = await ctx.newPage();
  opt.on('pageerror', (e) => errors.push(e.message));
  await opt.goto(`chrome-extension://${extId}/src/options.html`);
  await sleep(500);
  check('設定画面: 初期ルールは YouTube と Amazon の2件', (await opt.locator('#rules .rule').count()) === 2);
  await opt.click('#addRule');
  await opt.fill('#fDomains', 'https://www.shop.example.com/');
  await opt.fill('#fTest', 'https://shop.example.com/item/42?color=red#top');
  const testMsg = await opt.locator('#testResult').textContent();
  check('設定画面: URLの試し判定', testMsg.includes('https://shop.example.com/item/42?color=red') && !testMsg.includes('#top'), testMsg);
  await opt.click('#fAdvanced summary');
  await opt.fill('#fPattern', '(unclosed');
  await opt.click('#save');
  check('設定画面: 壊れた正規表現は保存しない', (await opt.locator('#formError').textContent()).length > 0);
  await opt.fill('#fPattern', '');
  await opt.click('#save');
  await sleep(500);
  const rules = await sw.evaluate(async () => (await chrome.storage.sync.get('settings')).settings.rules);
  check('設定画面: ルールが保存される', rules.length === 3 && rules[2].domains[0] === 'shop.example.com', JSON.stringify(rules[2]));
  await search.bringToFront();
  await search.click('#shop', { button: 'middle' });
  await sleep(1000);
  await search.click('#shop', { button: 'middle' });
  await sleep(1200);
  // 追加直後のタブは Playwright の ctx.pages() に載らないことがあるので、Chrome のタブ一覧で数える
  const shopTabs = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'https://shop.example.com/*' })).length);
  check('追加したサイト: 同じURLは2つ目をスキップ', shopTabs === 1, `tabs=${shopTabs}`);

  // 7. 同じ動画のページ内リンクから新しいタブ → 許可（意図的）
  const xTab = ctx.pages().find((p) => p.url().includes(X));
  await xTab.bringToFront();
  await xTab.click('#x', { button: 'middle' });
  await sleep(1200);
  check('リンク元が同じ動画なら許可', count(X) === 2);

  // 8. URL直接入力相当（リンク経由でない新規タブ）→ 許可
  const typed = await ctx.newPage();
  await typed.goto(`https://www.youtube.com/watch?v=${Y}`);
  await sleep(800);
  check('URL直接入力は許可', count(Y) === 2);

  // 9. スキップ記録とバッジ（1, 3x2, 4, 5, 6, 6b = 7件）
  const st = await sw.evaluate(async () => ({
    s: await chrome.storage.session.get(null),
    l: await chrome.storage.local.get(null),
    badge: await chrome.action.getBadgeText({}),
  }));
  check('スキップ記録', st.s.skipped.length === 7 && st.l.total === 7, `skipped=${st.s.skipped.length} total=${st.l.total}`);
  const badgeNow = await sw.evaluate(() => chrome.action.getBadgeText({}));
  check('バッジ表示', badgeNow === '7', `badge=${badgeNow}`);

  // 9b. バッジは2桁まで。99 の次は 1 に戻る
  const wrap = await sw.evaluate(async () => {
    const out = [];
    for (const n of [99, 100, 150]) {
      await chrome.storage.session.set({ unseen: n });
      await new Promise((r) => setTimeout(r, 200));
      out.push(await chrome.action.getBadgeText({}));
    }
    await chrome.storage.session.set({ unseen: 7 });
    await new Promise((r) => setTimeout(r, 200));
    return out;
  });
  check('バッジ: 99 の次は 1 に戻る', wrap.join(',') === '99,1,51', wrap.join(','));

  // 10. ポップアップ: 重複整理ボタン（X と Y がそれぞれ2つずつ開いている）
  const popup = await ctx.newPage();
  popup.on('pageerror', (e) => errors.push(e.message));
  await popup.goto(`chrome-extension://${extId}/src/popup.html`);
  await sleep(600);
  const btn = popup.locator('#cleanup');
  check('重複整理ボタンに件数表示', (await btn.isVisible()) && (await btn.textContent()).includes('2'), await btn.textContent());
  check('ポップアップに履歴表示', (await popup.locator('#list li').count()) === 7);
  await btn.click();
  await sleep(800);
  check('重複整理: 1つずつ残る', count(X) === 1 && count(Y) === 1, JSON.stringify(urls()));
  check('重複整理: 完了メッセージ', (await popup.locator('#cleanupNote').textContent()).includes('2'));

  // 10b. 整理後はボタンが「重複なし」になり押せない
  check('重複整理後: ボタンは押せない', (await btn.isDisabled()) && (await btn.textContent()).includes('重複'), await btn.textContent());

  // 10c. 重複がないときもボタンは出ている
  await popup.reload();
  await sleep(600);
  check('重複なし: ボタンは表示・無効', (await btn.isVisible()) && (await btn.isDisabled()));

  // ここからは Chrome のタブ一覧で数える（ctx.pages() には新しいタブが遅れて載ることがある）
  const tabCount = (id) =>
    sw.evaluate((id) => chrome.tabs.query({}).then((ts) => ts.filter((t) => (t.pendingUrl || t.url).includes(id)).length), id);
  const activeUrl = () => sw.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.url);

  // 13. ポップアップ: まだ開いているページは「表示」で切り替え、閉じたページは「開く」で開き直す
  await search.bringToFront();
  await search.click('#y', { button: 'middle' }); // Y は開いているのでスキップされ、履歴の先頭に入る
  await sleep(1200);
  await popup.reload();
  await sleep(600);
  const yItem = popup.locator('#list li').first();
  check('ポップアップ: 開いているページは「表示」', (await yItem.locator('button').textContent()) === '表示', await yItem.locator('button').textContent());
  const listBefore = await popup.locator('#list li').count();
  await yItem.locator('button').click();
  await sleep(800);
  check('ポップアップ「表示」: 既存タブに切り替え、タブは増えない', (await activeUrl()).includes(Y) && (await tabCount(Y)) === 1, await activeUrl());
  check('ポップアップ「表示」: 履歴から消える', (await popup.locator('#list li').count()) === listBefore - 1);

  await sw.evaluate(async (asin) => {
    const ts = await chrome.tabs.query({});
    await chrome.tabs.remove(ts.filter((t) => t.url.includes(asin)).map((t) => t.id));
  }, ASIN);
  await popup.bringToFront();
  await popup.reload();
  await sleep(600);
  const amzItem = popup.locator('#list li', { has: popup.locator(`span[title*="${ASIN}"]`) });
  check('ポップアップ: 閉じたページは「開く」', (await amzItem.locator('button').textContent()) === '開く', await amzItem.locator('button').textContent());
  await amzItem.locator('button').click();
  await sleep(1000);
  check('ポップアップ「開く」: 新しいタブで開く', (await tabCount(ASIN)) === 1);

  // 14. 同じタブの中でリンクから移動し、ほかのタブで開いているページになった → ほかのタブを閉じる
  await sw.evaluate(() => {
    globalThis.__hist = [];
    chrome.webNavigation.onHistoryStateUpdated.addListener((d) => globalThis.__hist.push(d));
  });
  const skippedBefore = (await sw.evaluate(() => chrome.storage.session.get('skipped'))).skipped.length;
  await search.bringToFront();
  await search.click('#y'); // 普通のクリック（同じタブで移動）。Y はほかのタブで開いている
  await sleep(1200);
  check('同じタブで移動: ほかのタブの同じページを閉じる', search.url().includes(Y) && (await tabCount(Y)) === 1, `${search.url()} Y=${await tabCount(Y)}`);
  check('同じタブで移動: 今のタブはそのまま表示', (await activeUrl()) === search.url(), await activeUrl());
  const skippedAfter = (await sw.evaluate(() => chrome.storage.session.get('skipped'))).skipped.length;
  check('同じタブで移動: 閉じたタブは履歴に残る', skippedAfter === skippedBefore + 1, `${skippedBefore} -> ${skippedAfter}`);

  // 14b. YouTube のようにページを読み直さず URL だけ変わる移動（history.pushState）
  await search.click('#spa');
  await sleep(1200);
  const hist = await sw.evaluate(() => globalThis.__hist.map((d) => `${d.transitionType}[${d.transitionQualifiers}]`));
  check('pushState での移動: ほかのタブの同じページを閉じる', search.url().includes(Z) && (await tabCount(Z)) === 1, `${search.url()} Z=${await tabCount(Z)} hist=${hist}`);

  // 14c. 同じ動画の中での移動（パラメータ違い）は、意図して開いた重複を閉じない
  const zTyped = await ctx.newPage();
  await zTyped.goto(`https://www.youtube.com/watch?v=${Z}`);
  await sleep(500);
  await search.bringToFront();
  await search.click('#z2');
  await sleep(1200);
  check('同じ動画の中での移動: ほかのタブは閉じない', search.url().includes('list=L') && (await tabCount(Z)) === 2, `Z=${await tabCount(Z)}`);

  // 14d. 戻る/進む は対象外
  const yTyped = await ctx.newPage();
  await yTyped.goto(`https://www.youtube.com/watch?v=${Y}`);
  await sleep(500);
  await search.bringToFront();
  await search.goBack({ waitUntil: 'commit' }).catch(() => {});
  await sleep(600);
  await search.goBack({ waitUntil: 'commit' }).catch(() => {});
  await sleep(1200);
  check('戻る: ほかのタブは閉じない', search.url().includes(Y) && (await tabCount(Y)) === 2, `${search.url()} Y=${await tabCount(Y)}`);

  // 14e. 裏のタブでの移動（自動再生など）では閉じない
  const xBefore = await tabCount(X);
  await zTyped.click('#x'); // zTyped は裏にある（検索タブと同じウィンドウ）。X はほかの裏のタブで開いている
  await sleep(1200);
  check('裏のタブでの移動: ほかのタブは閉じない', zTyped.url().includes(X) && (await tabCount(X)) === xBefore + 1 && (await activeUrl()) === search.url(), `X=${xBefore}->${await tabCount(X)} active=${await activeUrl()}`);

  // 一時停止のテスト用に、検索結果へ戻しておく（Y は yTyped で開いている）
  await search.goto('https://www.youtube.com/results?search_query=test');
  await sleep(500);

  // 11. 一時停止中はスキップしない
  await sw.evaluate(async () => {
    const { settings = {} } = await chrome.storage.sync.get('settings');
    await chrome.storage.sync.set({ settings: { ...settings, enabled: true, pauseUntil: Date.now() + 60000 } });
  });
  await sleep(300);
  await search.bringToFront();
  const before = count(Y);
  await search.click('#y', { button: 'middle' });
  await sleep(1200);
  const badge2 = await sw.evaluate(() => chrome.action.getBadgeText({}));
  check('一時停止中は重複でも開く', count(Y) === before + 1);
  check('一時停止中のバッジは OFF', badge2 === 'OFF', badge2);

  // 12. 設定画面
  await opt.reload();
  await sleep(500);
  check('設定画面: 追加したルールが一覧に出る', (await opt.locator('#rules .rule').count()) === 3);
  check('ページエラーなし', errors.length === 0, errors.join(' | '));

  await ctx.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
