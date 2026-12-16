# Once Upon a Tab – 重複タブ防止

**すでに開いているページを、リンクから新しいタブでもう一度開いてしまう**のを自動で防ぐ Chrome 拡張です。初期設定は YouTube と Amazon で、対象サイトは自由に追加できます。

検索結果や関連動画を中クリックで大量に開いたとき、「これさっきも開いたな」というタブが混ざらないようにします。ダイアログは出さず、操作も必要ありません。

## 動き

| 開き方 | 動作 |
|---|---|
| リンクを中クリック / Cmd(Ctrl)+クリック（裏で開く） | 重複なら黙って閉じる。フォーカスはそのまま。アイコンのバッジの数字が増える |
| `target=_blank` のリンクなど前面で開く | 重複なら閉じて、既に開いているタブへ切り替える |
| アドレスバーへの入力・貼り付け、タブの複製、ブックマーク | 常に開く（意図した操作とみなす） |
| 同じページ内のリンク（YouTube のタイムスタンプなど） | 常に開く |
| 同じタブの中での移動 | 対象外 |

ポップアップでは、次のことができます。

- スキップした履歴から開き直す
- すでに開いている重複タブをまとめて整理する
- 30分の一時停止、有効/無効の切り替え

## 対象サイト（ルール）

対象サイトは「ドメイン＋正規表現（省略可）」のルールで決めます。設定画面から追加・編集できます。

| 項目 | 内容 |
|---|---|
| ドメイン | 対象サイト。サブドメインも含む（例: `rakuten.co.jp` なら `item.rakuten.co.jp` も対象） |
| 正規表現（任意） | URL に当てはめ、`( )` でキャプチャした部分が同じなら同じページ。当てはまらない URL は対象外 |
| 正規表現なし | URL が完全に一致したら同じページ（`#` 以降だけ無視） |

初期ルール:

| サイト | 正規表現で取り出すもの | 同じとみなす例 |
|---|---|---|
| YouTube | 動画ID（11文字） | `watch?v=ID&pp=…` / `watch?v=ID&t=30s` / `youtu.be/ID` / `shorts/ID` / `live/ID` |
| Amazon | ドメイン＋ASIN | `/dp/ASIN` / `/商品名/dp/ASIN/ref=…?qid=…` / `/gp/product/ASIN` |

追加ルールの例:

```
楽天市場  rakuten.co.jp   （正規表現なし: URL一致）
GitHub    github.com      (github\.com/[^/]+/[^/]+/(?:issues|pull)/\d+)
```

## インストール（開発版）

1. `chrome://extensions` を開く
2. 右上の「デベロッパーモード」をオンにする
3. 「パッケージ化されていない拡張機能を読み込む」でこのフォルダを選ぶ

## 開発

```bash
npm test                    # URL判定・重複判定のユニットテスト
npm i                       # E2E と画像生成に使う Playwright を入れる
npm run test:e2e            # Chromium に拡張を読み込んで実際のタブ操作を検証（対象サイトへの通信は偽ページに差し替え）
npm run store-assets        # ストア用スクリーンショットとプロモタイルを生成（store-assets/ja, en）
npm run icons               # アイコン再生成（Pillow が必要）
npm run privacy             # PRIVACY.md から docs/privacy.html を生成（公開URL: https://kanetann.github.io/once-upon-a-tab/privacy.html）
npm run zip                 # Chrome Web Store 提出用 zip を作成
```

### 構成

- `src/rules.js`：ルールの判定（URL → コンテンツキー）と初期ルール（YouTube / Amazon）
- `src/decide.js`：重複判定と整理計画（純粋関数）
- `src/background.js`：タブの監視、スキップ処理、整理、バッジ
- `src/popup.*` / `src/options.*`：UI（`_locales` で日本語/英語）

### 仕組み

`chrome.webNavigation.onCreatedNavigationTarget` は、リンクから新しいタブが開かれたときにだけ発火します。アドレスバー入力やタブ複製では発火しません。そのため「リンクから開かれたタブ」だけを判定の対象にしています。リダイレクト経由（Google 検索結果、amzn.to など）で対象サイトに着く場合に備えて、タブが開いてから15秒以内の遷移も見ています。

## リリース

ストア申請に必要な文言・権限の説明・チェックリストは [STORE_LISTING.md](STORE_LISTING.md) にまとめています。

## 権限

| 権限 | 用途 |
|---|---|
| `tabs` | 開いているタブの URL を見て重複を判定する |
| `webNavigation` | リンクから新しいタブが開かれたことを検知する |
| `storage` | 設定とスキップ履歴を保存する |
| `alarms` | 一時停止の終了時にバッジを戻す |

サイトへのアクセス権限（ページの読み取りや変更）は一切使っていません。対象サイトを追加しても、新たな許可は求めません。

データは外部へ一切送信しません。詳しくは [PRIVACY.md](PRIVACY.md) を参照してください。

## ライセンス

MIT License（`LICENSE` を参照）。
