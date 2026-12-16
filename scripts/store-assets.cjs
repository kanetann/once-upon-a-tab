// Chrome Web Store 用の画像を生成する（スクリーンショット 1280x800 ×3、プロモタイル 440x280）。
// 拡張を Chromium に読み込み、実際の popup / 設定画面を撮影して合成する。
//   npm i && npm run store-assets            → store-assets/ja/*.png, store-assets/en/*.png
const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COPY = {
  ja: {
    font: '"Hiragino Sans", "Hiragino Kaku Gothic ProN", sans-serif',
    shots: [
      ['「これさっき見た」をなくす', 'すでに開いている動画や商品ページを新しいタブで開こうとすると、自動でスキップ。ダイアログも通知も出ません。'],
      ['スキップしても、すぐ開き直せる', 'スキップした履歴から1クリックで開き直せます。開きっぱなしの重複タブもまとめて整理。'],
      ['対象サイトは自由に追加', '初期設定は YouTube と Amazon。ドメインを入れるだけで、どのサイトにも使えます。正規表現で細かく判定することも。'],
    ],
    tagline: '同じタブは、一度だけ。',
    videos: ['はじめてのタブ整理術', '集中力を上げる作業環境', '5分でわかる最新ガジェット', '週末の作り置きレシピ', '朝のルーティン完全版', '旅行の荷造りテクニック'],
  },
  en: {
    font: 'system-ui, -apple-system, "Helvetica Neue", sans-serif',
    shots: [
      ['No more "I just saw this"', 'Opening a video or product page that is already open is skipped automatically. No dialogs, no pop-ups.'],
      ['Skipped? Reopen in one click', 'Reopen anything from the skipped list, and clean up duplicates that are already open.'],
      ['Add any site you like', 'YouTube and Amazon by default. Just enter a domain to use it anywhere, or fine-tune with a regular expression.'],
    ],
    tagline: 'Every tab, just once.',
    videos: ['Tab management 101', 'A focused desk setup', 'Gadgets in 5 minutes', 'Weekend meal prep', 'The perfect morning routine', 'Packing like a pro'],
  },
};

function feedPage(c) {
  const hues = [250, 200, 20, 140, 320, 40];
  const cards = c.videos
    .map(
      (v, i) => `<div class="card"><div class="thumb" style="background:linear-gradient(135deg,hsl(${hues[i]} 70% 62%),hsl(${hues[i] + 30} 70% 45%))"></div><div class="t">${v}</div><div class="m">12K · 3 days</div></div>`,
    )
    .join('');
  return `<!doctype html><meta charset=utf-8><style>
    body{margin:0;background:#fff;font-family:${c.font};padding:28px}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:22px}
    .thumb{aspect-ratio:16/9;border-radius:12px}
    .t{font-weight:600;margin-top:8px;font-size:15px}.m{color:#71717a;font-size:13px}
  </style><div class="grid">${cards}</div>`;
}

/** ツールバーの拡張アイコンとバッジの見本（スキップした件数が増える様子） */
function badgeMock() {
  return `<div class=notif><img src="${dataUrl(path.join(ROOT, 'icons/icon128.png'))}"><span class=nb>1</span></div>`;
}

function frame(c, [title, sub], img, imgWidth, overlay = '') {
  return `<!doctype html><meta charset=utf-8><style>
    body{margin:0;width:1280px;height:800px;display:flex;align-items:center;gap:56px;padding:0 72px;box-sizing:border-box;
      background:linear-gradient(135deg,#eef2ff,#e0e7ff 55%,#c7d2fe);font-family:${c.font};color:#1e1b4b}
    .copy{flex:0 0 380px}
    h1{font-size:38px;line-height:1.3;margin:0 0 20px}
    p{font-size:19px;line-height:1.7;margin:0;color:#3730a3}
    .brand{display:flex;align-items:center;gap:10px;margin-bottom:36px;font-weight:700;font-size:18px}
    .brand img{width:36px;height:36px}
    .shot{flex:1;display:flex;justify-content:center;position:relative}
    .notif{position:absolute;top:-30px;right:-18px;display:flex;padding:12px;
      border-radius:16px;background:rgba(250,250,252,.96);box-shadow:0 18px 50px rgba(30,27,75,.3);border:1px solid rgba(0,0,0,.06)}
    .notif img{width:40px;height:40px;border-radius:9px;box-shadow:none}
    .nb{position:absolute;right:4px;bottom:4px;min-width:24px;height:22px;padding:0 6px;border-radius:11px;background:#dc2626;color:#fff;
      font:700 14px/22px system-ui;text-align:center;box-sizing:border-box}
    .shot > img{width:${imgWidth}px;border-radius:14px;box-shadow:0 24px 60px rgba(30,27,75,.25)}
  </style>
  <div class=copy><div class=brand><img src="${dataUrl(path.join(ROOT, 'icons/icon128.png'))}">Once Upon a Tab</div><h1>${title}</h1><p>${sub}</p></div>
  <div class=shot><img src="${img}">${overlay}</div>`;
}

function tile(c) {
  return `<!doctype html><meta charset=utf-8><style>
    body{margin:0;width:440px;height:280px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
      background:linear-gradient(135deg,#6366f1,#4338ca);font-family:${c.font};color:#fff}
    img{width:88px;height:88px;filter:drop-shadow(0 8px 20px rgba(0,0,0,.25))}
    .n{font-size:30px;font-weight:700}.t{font-size:17px;opacity:.9}
  </style><img src="${dataUrl(path.join(ROOT, 'icons/icon128.png'))}"><div class=n>Once Upon a Tab</div><div class=t>${c.tagline}</div>`;
}

const dataUrl = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
const bufUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;

/**
 * 指定した言語だけを含む拡張のコピーを一時フォルダに作る。
 * macOS の Chrome は --lang を無視して OS の言語で表示するため、言語ファイルを1つに絞って固定する。
 */
function extensionFor(lang) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ouat-ext-${lang}-`));
  for (const name of ['manifest.json', 'src', 'icons']) {
    fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  }
  fs.cpSync(path.join(ROOT, '_locales', lang), path.join(dir, '_locales', lang), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  manifest.default_locale = lang;
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return dir;
}

async function run(lang) {
  const c = COPY[lang];
  const out = path.join(ROOT, 'store-assets', lang);
  fs.mkdirSync(out, { recursive: true });
  const extDir = extensionFor(lang);

  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'ouat-')), {
    channel: 'chromium',
    headless: true,
    locale: lang,
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, `--lang=${lang}`],
  });
  await ctx.route(/youtube\.com/, (r) => r.fulfill({ contentType: 'text/html', body: feedPage(c) }));
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const extId = new URL(sw.url()).host;
  await sleep(500);

  // 1) 一覧ページ（アイコンとバッジの見本は合成時に重ねる）
  const feed = await ctx.newPage();
  await feed.setViewportSize({ width: 900, height: 560 });
  await feed.goto('https://www.youtube.com/');
  await sleep(500);
  const shot1 = await feed.screenshot();

  // 2) ポップアップ（履歴と整理ボタンを用意）
  const now = Date.now();
  await sw.evaluate(
    async ({ videos, now }) => {
      await chrome.storage.session.set({
        skipped: videos.slice(0, 5).map((title, i) => ({ title, url: 'https://www.youtube.com/', at: now - i * 240000 })),
        unseen: 0,
      });
      await chrome.storage.local.set({ total: 128 });
    },
    { videos: c.videos, now },
  );
  for (let i = 0; i < 2; i++) await (await ctx.newPage()).goto('https://www.youtube.com/watch?v=aaaaaaaaaaa');
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 360, height: 420 });
  await popup.goto(`chrome-extension://${extId}/src/popup.html`);
  await sleep(700);
  const shot2 = await popup.screenshot({ clip: await popup.evaluate(() => ({ x: 0, y: 0, width: 360, height: document.body.scrollHeight })) });

  // 3) 設定画面
  const opt = await ctx.newPage();
  await opt.setViewportSize({ width: 640, height: 600 });
  await opt.goto(`chrome-extension://${extId}/src/options.html`);
  await sleep(300);
  // 追加したサイトの例を入れておく
  await opt.evaluate(async () => {
    const { DEFAULT_RULES } = await import('./rules.js');
    const { settings = {} } = await chrome.storage.sync.get('settings');
    await chrome.storage.sync.set({
      settings: {
        ...settings,
        rules: [
          ...DEFAULT_RULES,
          { id: 'rakuten', name: 'Rakuten', domains: ['rakuten.co.jp'], pattern: '', enabled: true },
          { id: 'github', name: 'GitHub', domains: ['github.com'], pattern: String.raw`(github\.com/[^/]+/[^/]+/(?:issues|pull)/\d+)`, enabled: true },
        ],
      },
    });
  });
  await opt.reload();
  await sleep(500);
  // 「対象サイト」の欄だけを撮る
  await opt.evaluate(() => Object.assign(document.querySelector('main > section').style, { padding: '20px', background: 'var(--bg)' }));
  const shot3 = await opt.locator('main > section').first().screenshot();

  // 合成
  const canvas = await ctx.newPage();
  canvas.setDefaultTimeout(10000);
  const compose = async (html, w, h, file) => {
    await canvas.setViewportSize({ width: w, height: h });
    await canvas.setContent(html);
    await sleep(200);
    // ストアは等倍を求めるので deviceScaleFactor の2倍を戻す
    const buf = await canvas.screenshot({ scale: 'css' });
    fs.writeFileSync(path.join(out, file), buf);
  };
  await compose(frame(c, c.shots[0], bufUrl(shot1), 680, badgeMock()), 1280, 800, 'screenshot-1-skip.png');
  await compose(frame(c, c.shots[1], bufUrl(shot2), 360), 1280, 800, 'screenshot-2-popup.png');
  await compose(frame(c, c.shots[2], bufUrl(shot3), 620), 1280, 800, 'screenshot-3-options.png');
  await compose(tile(c), 440, 280, 'promo-tile-440x280.png');

  await ctx.close();
  console.log(`store-assets/${lang}: done`);
}

(async () => {
  for (const lang of ['ja', 'en']) await run(lang);
})();
