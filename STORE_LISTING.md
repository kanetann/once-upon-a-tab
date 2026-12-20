# Chrome Web Store 掲載素材

申請フォームにそのまま貼れる文言。画像は `npm run store-assets` で `store-assets/{ja,en}/` に生成される。

## 拡張機能名（`_locales/*/messages.json` の `extName` から自動で入る）

- 日本語: Once Upon a Tab – 重複タブ防止
- 英語: Once Upon a Tab – Duplicate Tab Blocker

## 短い説明（`extDescription`、132文字以内）

- 日本語: すでに開いているページを、リンクから新しいタブでもう一度開こうとすると自動でスキップします。初期設定はYouTubeとAmazon。対象サイトは自由に追加できます。
- 英語: Skips opening a page in a new tab from a link when it's already open. YouTube and Amazon by default; add any site you like.

## 詳しい説明

### 日本語

```
検索結果から気になる動画や商品をどんどん新しいタブで開いていったら、「これさっきも開いたな」というタブがいくつも混ざっていた——そんな時間のムダをなくす拡張機能です。

すでに開いているページを、リンクから新しいタブでもう一度開こうとすると、自動でスキップします。ダイアログは出ないので、普段どおりクリックするだけです。

■ 主な機能
・重複タブを自動でスキップ
  - 裏で開いたとき（中クリックなど）は、黙って閉じるだけ。今見ているページはそのまま
  - 前面で開いたときは、すでに開いているタブに切り替え
・同じタブの中でリンクをクリックして、ほかのタブで開いているページに移動したときは、ほかのタブを閉じて重複を解消（表示中・ピン留め・音声再生中のタブは閉じません）
・スキップした件数をアイコンのバッジで表示。通知やポップアップで作業を邪魔しません
・スキップした履歴から1クリックで移動。まだ開いていればそのタブに切り替え、閉じていれば開き直し
・アドレスバーへの貼り付けなどで開いた重複タブも、アイコンから1クリックでまとめて整理
・30分の一時停止

■ 対象サイト
初期設定は YouTube と Amazon です。
・YouTube：通常動画・ショート・ライブ。youtu.be の短縮URLや、再生位置・プレイリスト付きのURLも同じ動画として判定
・Amazon：商品ページ。商品名や検索条件が付いたURLも同じ商品として判定（各国のストアに対応）

設定画面から、ほかのサイトも自由に追加できます。
・ドメインを入れるだけで、そのサイトで「URLが同じページ」をスキップ（例: 楽天市場、価格.com、GitHub など）
・正規表現を使えば「URLのこの部分が同じなら同じページ」という細かい判定も可能。入力欄で試しにURLを当てはめて確認できます

■ 意図した操作はそのまま開きます
アドレスバーへのURL入力・貼り付け、タブの複製、ブックマーク、同じページ内のリンクからは、重複していてもそのまま開きます。

■ プライバシー
開いているタブのURLは重複の判定にだけ使い、外部へは一切送信しません。解析ツールや広告もありません。
```

### 英語

```
You open a bunch of search results in new tabs, then realize half of them are videos or products you already have open. Once Upon a Tab stops that from happening.

When you open a page from a link in a new tab and that page is already open, the new tab is skipped automatically. No dialogs — just click as usual.

Features
- Skips duplicate tabs automatically
  - Opened in the background (middle-click etc.): the duplicate is quietly closed and you stay where you are
  - Opened in the foreground: you're switched to the tab that's already open
- Click a link in the same tab to a page that's open in another tab, and the other tab is closed (tabs that are visible, pinned or playing sound are kept)
- The toolbar badge counts skipped tabs — no notifications or pop-ups to interrupt you
- Jump to anything in the skipped list in one click: switch to it if it's still open, or reopen it
- Clean up duplicates already open (e.g. pasted URLs) in one click from the toolbar
- Pause for 30 minutes

Sites
YouTube and Amazon are set up by default.
- YouTube: videos, Shorts and live streams. youtu.be links and URLs with timestamps or playlists count as the same video
- Amazon: product pages. URLs with product names or search parameters count as the same product (all country stores)

Add any other site from the settings page.
- Just enter a domain to skip pages with the same URL on that site
- Or use a regular expression to decide which part of the URL identifies a page, and try it out on a sample URL right in the settings

Intentional duplicates still open
URLs typed or pasted into the address bar, duplicated tabs, bookmarks and links within the same page always open.

Privacy
Open tab URLs are only used to detect duplicates and are never sent anywhere. No analytics, no ads.
```

## カテゴリ

仕事効率化（Productivity） > ツール

## 単一用途（Single purpose）

- 日本語: すでに開いているページを、リンクから新しいタブで重複して開くのを防ぐこと。
- 英語: Prevent opening a page in a new tab from a link when the same page is already open.

## 権限の正当化（Permission justification）

| 権限 | 日本語 | 英語 |
|---|---|---|
| `tabs` | 開いているタブのURLを参照し、新しく開かれたタブと同じページがすでに開いているかを判定するため。重複タブを閉じたり、既存のタブへ切り替えたりするためにも使用する。 | To read the URLs of open tabs and determine whether a newly opened tab shows a page that is already open, and to close the duplicate or switch to the existing tab. |
| `webNavigation` | タブがリンクから開かれたのか（判定対象）、アドレスバー入力やタブ複製など意図した操作なのか（対象外）を区別するため。同じタブの中でのリンクの移動と、戻る/進む・再読み込みを区別するためにも使用する。 | To tell whether a tab was opened from a link (checked) or by an intentional action such as typing a URL or duplicating a tab (not checked), and to tell link clicks within a tab apart from back/forward and reloads. |
| `storage` | 設定（対象サイトのルールなど）と、直近にスキップしたタブの履歴（最大30件）、各タブで開いている対象ページの識別子を保存するため。履歴と識別子はブラウザ終了で消去。 | To store settings (such as site rules), a short list of recently skipped tabs (max 30) and which supported page each tab shows. The list and page identifiers are cleared when the browser closes. |
| `alarms` | 一時停止の終了時刻にアイコンの表示を元に戻すため。 | To restore the toolbar badge when a pause ends. |

ホスト権限（サイトへのアクセス権限）は使用していない。ページの内容の読み取りや変更は一切行わない。

リモートコード: 使用していない。

## データの使用（Privacy practices）

- 収集するデータ: **なし**（「ウェブ履歴」にもチェックしない。URLは端末内で判定にだけ使い、送信しないため）
- 次の3点に同意: 第三者への販売なし / 単一用途と無関係な利用なし / 信用力判断などへの利用なし

## プライバシーポリシーURL

https://kanetann.github.io/once-upon-a-tab/privacy.html

（GitHub Pages で `main` ブランチの `docs/` を公開。`PRIVACY.md` を直したら `npm run privacy` で `docs/privacy.html` を作り直して push する）

## 画像素材

| 種類 | サイズ | ファイル |
|---|---|---|
| アイコン | 128×128 | `icons/icon128.png` |
| スクリーンショット | 1280×800 | `store-assets/{ja,en}/screenshot-1-skip.png` / `screenshot-2-popup.png` / `screenshot-3-options.png` |
| プロモタイル（小） | 440×280 | `store-assets/{ja,en}/promo-tile-440x280.png` |

## 申請前チェックリスト

- [x] Chrome Web Store デベロッパー登録（初回のみ 5 ドル。yt-caption-translator で登録済み）
- [x] `manifest.json` の `version` を確定し、`npm run zip` で zip を作成（0.4.0 / 0.5.0）
- [x] `docs/privacy.html` を公開して URL を確定
- [x] 実際の YouTube / Amazon と、追加したサイトで一通り動作確認
- [x] 掲載情報（上記）・画像・カテゴリ・言語（日本語/英語）を入力
- [x] 公開範囲（公開 / 限定公開）を選んで審査に提出（2026-12-17 に 0.4.0、2026-12-20 に 0.5.0 を申請）
