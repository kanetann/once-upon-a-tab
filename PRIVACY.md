# プライバシーポリシー（Once Upon a Tab）

最終更新日: 2026年12月20日

## 参照する情報

Once Upon a Tab は、重複タブを判定するために、ブラウザで開いているタブの URL とタイトルを参照します。参照した情報は端末内で判定に使うだけで、外部へは送信しません。

ページの内容を読み取ったり変更したりすることはありません。

## 保存する情報

ブラウザ内（`chrome.storage`）に、次のデータだけを保存します。

- 設定（有効/無効、対象サイトのルール、一時停止の終了時刻など）。Chrome の同期機能が有効な場合は、同じ Google アカウントの Chrome 間で同期されます
- 直近にスキップしたタブの URL・タイトル・時刻（最大30件）。ブラウザを終了すると消えます
- 対象サイトのページを開いているタブごとの、ページの識別子（YouTube の動画ID、Amazon の商品ID、追加したサイトでは URL など）。同じタブの中での移動で重複ができたかを判定するためだけに使い、ブラウザを終了すると消えます
- スキップした累計件数

## 外部への送信

いかなるデータも、開発者を含む第三者や外部サーバーへ送信しません。解析ツールや広告も使っていません。

## データの削除

拡張機能をアンインストールすると、保存したデータはすべて削除されます。

---

# Privacy Policy (Once Upon a Tab)

Last updated: December 20, 2026

## Information accessed

Once Upon a Tab reads the URLs and titles of your open tabs to detect duplicates. This information is used only on your device and is never sent anywhere.

It never reads or modifies page content.

## Information stored

Only the following is stored in your browser (`chrome.storage`):

- Settings (on/off, site rules, pause end time, etc.). If Chrome sync is on, they sync between your Chrome browsers signed in to the same Google account
- The URL, title and time of up to 30 recently skipped tabs, cleared when the browser closes
- For each tab showing a supported site, an identifier of the page (a YouTube video ID, an Amazon product ID, or the URL for sites you add). It is used only to detect duplicates created by moving within a tab, and is cleared when the browser closes
- The total number of skipped tabs

## Sharing

No data is sent to the developer, third parties or any server. No analytics or ads are used.

## Deletion

Uninstalling the extension deletes all stored data.
