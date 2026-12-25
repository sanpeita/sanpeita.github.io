# うのっち ポートフォリオ

`https://unotchi.com/` で公開する、うのっちの公式ポートフォリオです。`https://sanpeita.github.io/` は同じ内容へ301転送されます（公開URLの正本ホストはリポジトリ直下の `CNAME` が決めます）。

## 目的

- 初見の人に、`教育 × 制作 × VTuber` の活動軸を短時間で伝える
- オーディションや登壇応募で、代表動画・思想・制作実績を1つのURLから確認できるようにする
- YouTube、note、外部ポートフォリオへの入口を整理する

## 更新方針

- 本人事実と活動状況の正本は、`vtuber-ted-project/START_HERE.html` とする
- この公開サイトは、正本から審査向けに情報を選び直した編集投影として更新する
- 正本と公開サイトに差がある場合は、公開側で事実を推測して補わず、正本を確認してから反映する
- 代表動画は4本程度に絞り、役割が重複しないようにする
- 再生数は変動するため、サイト本文には固定表示しない
- 受賞・所属・経歴は、公開一次情報または確認済み記録があるものだけ記載する
- `うのっちナビ` は登録済みの公開情報だけを検索し、質問文を外部へ送信しない

## 構成

- `index.html` — ページ本文
- `styles.css` — デザインとレスポンシブ表示
- `images/` — 画像資産とSNS共有画像
- `assets/chatbot/knowledge.json` — うのっちナビの事実・回答・関連リンク・おすすめ質問
- `assets/chatbot/chatbot.js` — 右下ウィジェットの表示と操作
- `assets/chatbot/search-core.js` — Fuse.js検索と回答選択
- `assets/chatbot/tour-core.js` — おすすめツアーの検証と前後遷移
- `assets/chatbot/fuse.min.js` — 同梱しているFuse.js 7.1.0（Apache-2.0。ライセンスは同ディレクトリ内）
- `exhibits/` — Web作品・ゲーム等の作品情報の正本、manifest、JSON Schema
- `assets/exhibits/` — 正本の共通ローダー、Webカード描画、共通サムネイル
- `scripts/add-exhibit.ps1` — URLから作品JSONとmanifestを更新するAI非依存CLI
- `.codex/skills/exhibit-add/` — CLIを呼び出すCodex Skill
- `lab/virtual-world/` — Three.jsで作る、独立した歩ける展示室（PHASE 0〜3公開済み。5室・90秒ガイド・展示一覧・文字ポートフォリオへの出口）
- `agent/profile.json` — 検索・回答エージェント向けの、人物・活動・代表作の構造化正本
- `scripts/generate-agent-files.mjs` — `agent/profile.json` と `exhibits/` からエージェント向け入口を生成するCLI
- `scripts/check-freshness.mjs` — 更新日のズレ・古い期間表記・外部リポジトリとの版数不一致を検査する読み取り専用CLI
- `.github/workflows/freshness-check.yml` — 毎週月曜 09:00 JST に鮮度チェックを実行し、差分を Issue へ通知する監視ワークフロー
- `robots.txt` — クロール方針（手書きの静的ファイル）と `sitemap.xml`（生成物）
- `llms.txt` / `llms-full.txt` / `llms.json` — エージェント向けの要約・全文・構造化データ（生成物）

## 検索・回答エージェント向けの入口

検索や回答のために訪れたAIエージェント（AI検索、AIブラウザ、回答エンジン）が、事実を取り違えずに読める入口を公開しています。人間向けのページ構成は変えません。

| ファイル | 役割 | 作り方 |
| --- | --- | --- |
| `robots.txt` | クロール方針。全URLを許可し、主なAIエージェントを明示する | 手書き（方針の変更時だけ編集） |
| `sitemap.xml` | 公開URLの一覧。`/lab/virtual-world/` は `noindex` のため載せない | 生成 |
| `llms.txt` | 要約と主要リンク（llms.txt形式） | 生成 |
| `llms-full.txt` | 確認済み事実の全文。`knowledge.json` の15カテゴリを落とさない | 生成 |
| `llms.json` | 機械可読な構造化データ（人物・作品・ゲーム・FAQ） | 生成 |

正本は `agent/profile.json`（人物・活動・代表作・リンク）、`exhibits/`（公開作品）、`assets/chatbot/knowledge.json`（確認済み事実）です。生成物は実行時刻に依存せず、`agent/profile.json` の `updated` を日付に使います。

公開URLの正本ホストは `https://unotchi.com`（ルートの `CNAME`）です。`https://sanpeita.github.io` はホスト全体（作品ページも含む）が301転送なので、新しい絶対URLには使いません。作品URLも `exhibits/*.json` で unotchi.com を使います。

`index.html` の `<head>` には `Person` / `WebSite` / `ProfilePage` のJSON-LDを直接置いています。値を変えるときは `agent/profile.json` と揃えてください（テストが一致を検証します）。

### 入口を更新する

正本を変えたら、必ず再生成して検査します。

```powershell
node scripts/generate-agent-files.mjs
node --test tests/*.test.cjs
```

`tests/agent-files.test.cjs` が、生成物と正本の一致、JSON-LDと `agent/profile.json` の一致、公開作品の並び順、`robots.txt`・`sitemap.xml` の内容、禁止の本人性表現の不在を検証します。作品を追加したときも同じ手順です。

記載できるのは公開情報と本人確認済みの記録だけです。賞歴・数値・関係性を推測で補わず、再生数やフォロワー数は固定表示しません。

## コンテンツ鮮度チェック（更新時の確認・週次監視）

ポートフォリオの更新日・最近作・固定期間表記・コピーライト年・公開リポジトリとのズレを確認するため、読み取り専用の検査CLIと週次監視ワークフローを用意しています。

```powershell
node scripts/check-freshness.mjs            # オフライン検査（更新作業の前後に実行）
node scripts/check-freshness.mjs --online   # gh CLI経由でGitHub公開リポジトリの更新・版数も確認
node scripts/check-freshness.mjs --strict   # warn以上があれば終了コード1
node scripts/check-freshness.mjs --json     # 機械可読なJSON出力
```

### 更新タイミングごとの手順

1. 正本（`agent/profile.json` / `exhibits/*.json` / `assets/chatbot/knowledge.json` / `index.html`）を更新したら、`agent/profile.json` の `updated` を当日（JST）に揃える
2. 生成物を再生成する：`node scripts/generate-agent-files.mjs`
3. テスト・空白チェック・鮮度チェックを通す：
   ```powershell
   node --test tests/*.test.cjs
   git diff --check
   node scripts/check-freshness.mjs --online
   ```
4. 週次監視（`.github/workflows/freshness-check.yml`）は毎週月曜 09:00 JST（00:00 UTC）と手動実行（`workflow_dispatch`）で `check-freshness.mjs --online` を実行し、`error` または `warn` がある間はラベル `freshness-monitor` の単一Issue「コンテンツ鮮度チェック（自動監視）」を作成・更新します。0件になると自動でクローズし、再び `error` / `warn` が出ると同じ Issue を再オープンします。

外部サービスの版数や投稿（note / YouTube など）は自動では書き換えないため、Issue や CLI の出力をもとに本人確認のうえで正本を更新してください。

### 見送り確定の抑制リスト

`scripts/check-freshness.mjs` の `SUPPRESSED_FINDINGS` に、見送りが確定した指摘（`code` とメッセージの部分一致）を登録すると、報告と Issue から除外されます。現在は次の2件を抑制しています。

- `hardcoded-period-stale`（「2026年7月〜8月」などの固定期間表記）
- `latest-label-stale`（「最新作」ラベル）

見送りを解除するときは、この配列から該当行を削除します。

## 作品情報の正本

Webアプリ、ゲーム、ツール等の登録作品は、1作品1ファイルの `exhibits/*.json` を正本とします。`index.html` と `lab/virtual-world/world.js` に作品名・説明・URLを重複記述しません。

`exhibits/manifest.json` はGitHub Pagesで利用できないディレクトリ走査の代わりに、読み込むJSONファイルを列挙します。`assets/exhibits/exhibit-data.mjs` がmanifestと各JSONを検証し、次の2つのViewへ渡します。

```text
exhibits/*.json
       ├─ assets/exhibits/exhibit-catalog.js → 通常Web作品カード
       └─ lab/virtual-world/world.js          → 3D展示物・説明パネル
```

必須項目と型は `exhibits/schema.json` が正本です。最低限 `id`、`title`、`type`、`url`、`description`、`thumbnail`、`status`、`web.visible`、`gallery3d.visible`、`gallery3d.room` を持たせます。公開Viewへ出るのは `status: "published"` の作品だけです。

Webは `featured`、`order`、タイトルの順で整列します。3Dは `gallery3d.room` と `gallery3d.order` から各室の壁面スロットへ自動配置します。各室の自動枠は8件です。厳密な配置または9件目以降は、JSONへ `gallery3d.position` と必要に応じて `gallery3d.rotation` を指定します。

JSONや画像は先頭 `/` を使わず、リポジトリルート相対で記述します。View側は `import.meta.url` からURLを解決するため、ローカルHTTPサーバーとGitHub Pagesのリポジトリサブパスのどちらでも動作します。`file://` では `fetch()` を検証できません。

### 作品を追加する

URLだけで登録できます。ページの到達確認、title/description metadata取得、ID生成、重複確認、JSON生成、manifest更新、書き込み後検証をCLIが行います。

```powershell
.\scripts\add-exhibit.ps1 -Url "https://example.github.io/app/"
```

必要に応じて `-Title`、`-Description`、`-Repository`、`-Type`、`-Category`、`-Tags`、`-Thumbnail`、`-Room`、`-Order`、`-GalleryOrder`、`-Featured` を指定できます。追加後は必ず次を実行し、HTTPサーバー経由でトップと展示室を確認します。

```powershell
node --test tests/*.test.cjs
git diff --check
python -m http.server 8000
```

Codexでは `$exhibit-add` を使うか、「このPagesをポートフォリオと3D展示室に追加して」とURLを渡します。Skillも同じCLIを呼ぶため、登録ロジックは二重化しません。

### 審査・応募で公開ゲームを提示する

公開ゲームをまとめて提示するときの正本URLは `https://unotchi.com/#playable-games` です。トップページ内で作者の活動背景を確認でき、アンカーからゲーム一覧へ直行し、各カードの「今すぐ遊ぶ」からGitHubではなく公開プレイ版を開けます。

`https://unotchi.com/lab/virtual-world/` は体験型の第二導線です。審査フォームには文字ポートフォリオのアンカーを優先し、3D展示室は補足として使います。通常ブラウザで公開中であることと、YouTube Playables対応・Certification準備が完了していることは別の状態として扱います。

## バーチャル展示室（PHASE 0–3）

`/lab/virtual-world/` は、トップページから案内する独立ページです。5室の展示をWASDで巡るほか、90秒ガイドや展示一覧からも作品を開けます。JavaScriptが使えない場合も展示一覧の実リンクで移動でき、文字ポートフォリオは既定入口のままです。

## トップ画像

- `images/unotchi-official-standing.png`
  - うのっちの公式立ち絵の原寸PNG。
  - 画像自体は切り取らず、トップページ側でバストアップ表示に調整する。
- ファンアート画像は削除せず、`images/davi.jpeg` をヘッダーとフッターのアイコンとして引き続き使用する。
- `images/デイヴィデフォルメイラスト.jpeg` も元のファンアート資産として保持する。

## 保存対象の旧資産

- `images/kabe_viper_white.png`
  - かつてShadeでモデリングしたバイパー2をもとに制作した壁紙。
  - うのっちの制作の原点にあたるため、明示的な許可なしに削除しない。
  - 現在のサイトでは、ページ下部の `ARCHIVE / CREATOR ORIGIN` 欄に使用する。

GitHub Pagesは `master` ブランチのルートを公開対象として運用します。

## うのっちナビ 1.1

右下のファンアートアイコンから開く、ブラウザ完結型のポートフォリオ案内です。外部AI APIやサーバーは使わず、`assets/chatbot/knowledge.json` の15カテゴリをFuse.jsで検索し、welcome画面から7stepのおすすめツアーも案内します。

### 知識を追加・更新する

1. `assets/chatbot/knowledge.json` の `intents` に、重複しない `id` を持つ項目を追加または編集する
2. `facts` は公開一次情報または確認済み記録だけに限定する
3. `answers` は `facts` の範囲を越えず、回答ごとに重複しない `id` を付ける
4. `keywords` と `questions` に自然な検索語を追加する
5. `links` は実在URLまたはページ内の実在アンカーだけを使う
6. `suggestions` は、次に案内したい既存intentへ自然につながる質問文にする
7. `welcome.intentIds` は初見向けの4カテゴリ、`tours[].steps` は既存intentへの参照として管理する
8. JSON構文、15カテゴリの検索、範囲外質問、ツアー境界を確認してから公開する

回答文はサイト閲覧時に生成しません。複数の登録済み回答がある場合だけ、直前と同じ回答を避けながら選びます。

ローカルの検索受け入れテストは、リポジトリ直下で次を実行します。

```powershell
node --test tests/*.test.cjs
```
