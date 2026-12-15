<div align="center">

<img src="../assets/logo.svg" alt="felis のピクセルキャット" width="120" height="120">

# felis

**自分の環境で動く、能動的な AI エージェントのチーム。**

名前、役割、記憶、そして自分専用のコンピューターを持つエージェント。話しかけられるのを待たずに働きます。セルフホスト型で、あなた自身の API キーやサブスクリプションで動きます。

[🇬🇧 English](../../README.md) · [🇫🇷 Français](README.fr.md) · [🇪🇸 Español](README.es.md) · [🇩🇪 Deutsch](README.de.md) · [🇯🇵 日本語](README.ja.md) · [🇨🇳 中文](README.zh.md)

[はじめる](#はじめる) · [機能](#機能) · [インスタンスを公開する](../exposer.md) · [開発](#開発)

</div>

---

## なぜ felis なのか

多くのアシスタントはメッセージを待ち、答え、そして忘れます。felis は逆の発想です。エージェントは**同僚**です。Discord のようなチャット空間に住み、メールの受信、時刻、イベントなどで自ら目を覚まし、自分のコンピューターで作業し、記憶を持ち、重要なことの前にはあなたの承認を求めます。すべてあなたの手元に残ります。コンテナ 1 つ、SQLite ファイル 1 つ、保存時に暗号化されたシークレット。

## 機能

- **Discord 風チャット**: ワークスペース、チャンネル、スレッド、DM、`@メンション`、`#アーティファクト`。ネットワーク切断後に再開するストリーミング応答。
- **ファイルとしてのエージェント**: 各エージェントは `.md`（YAML ヘッダー + 指示）で、読む・バージョン管理する・編集することができます。リーダーのエージェントは、自身の権限の範囲内で部下を作成・管理できます。
- **モデルを選ぶ**: API キー（OpenCode Go、DeepSeek、OpenAI、Anthropic、OpenRouter、Inception）またはサブスクリプション（Claude Agent SDK 経由の Claude、`codex app-server` 経由の Codex）。思考の強度はエージェントごとに調整できます。
- **エージェントごとのコンピューター**: コンテナ内の本物の Linux デスクトップ（シェル、ファイル、Chromium）。ブラウザでライブ画面を見て、**操作を引き継げます**。あなたがクリックし、エージェントが再開します。キュー付きの共有コンピューター、人間への引き継ぎ（ログイン、CAPTCHA）にも対応。
- **能動的**: トリガー、ハートビート、ワークフロー。センサー（隔離して読む IMAP メールボックス、OAuth の Google カレンダー）。プッシュ通知。
- **記憶とライブラリ**: 型付きの記憶（恒久、言及、推定、一時）を確認・修正・削除できます。`[[ウィキリンク]]` 付きの Markdown ライブラリは **Obsidian** の保管庫形式。再利用できるスキル。
- **ツール**: 完全な MCP クライアント（stdio、HTTP、OAuth）、Playwright ブラウザ、言語サーバー、サブエージェント、⌘K、生成されるインターフェース（A2UI）、会話内のファイル。
- **アーティファクトとデザイン**: エージェントが **Web アプリ**や**デザイン**を作成。バージョン管理され、アカウント不要の**リンクで公開**できます。
- **セキュリティ第一**: エージェントのあらゆる操作は唯一の検問所 `authorize()` を通ります。承認カード。AES-256-GCM の**保管庫**（エージェントは `{{vault:名前}}` という参照だけを扱い、値は決して扱いません）。エージェントは自分の権限・モデル・予算を変更できません。パスワードでサインインし、必要なら**パスキー**または TOTP を第2要素にできます。
- **作り込み**: フランス語と英語の UI、ライト/ダークテーマ、インストール可能なアプリ（PWA）。

## はじめる

### Mac で、サーバーなし

アプリをダウンロード: [Apple シリコン Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-arm64.dmg) または [Intel Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-x64.dmg)。felis を「アプリケーション」にドラッグし、初回起動時に システム設定 › プライバシーとセキュリティ ›「このまま開く」で確認します。その後「この Mac で felis を使う」を選ぶと、アプリが felis をダウンロードして自分で動かします。別の場所でホストされているインスタンスにも接続できます。

### サーバーで

前提: Compose 付きの Docker。`ghcr.io` で公開されるイメージ（`felis` と `felis-computer`、amd64 と arm64）は、`main` の更新とリリースのたびに GitHub がビルドします。各リリースは [releases](https://github.com/thx-42/felis/releases) で `felis-node`（macOS と Linux）も公開します: `./felis-node pair <コード> --server <URL>`。

```sh
curl -fsSLO https://raw.githubusercontent.com/thx-42/felis/main/compose.yaml
docker compose up -d
```

<http://localhost:8787> を開くと、セットアップ画面でパスワードによるアカウントが作成されます。あとで「設定 › セキュリティ」からパスキーを第2要素として追加できます。

| 変数 | 役割 | 既定値 |
| --- | --- | --- |
| `FELIS_ORIGIN` | 公開 URL（パスなし。パスキーの識別子） | `http://localhost:8787` |
| `FELIS_TRUST_PROXY` | `none`、`cloudflare`、または `x-forwarded-for:<n>` | `none` |
| `FELIS_TAG` | `latest`、または固定するバージョン（`0.4.0`） | `latest` |
| `FELIS_OWNER` | イメージを公開する GitHub アカウント | `thx-42` |

**Nightly ビルド**は `dev` から作られます（Docker イメージと Mac アプリ。不具合の可能性があります）: `docker compose -f compose.nightly.yaml up -d` を実行するか、設定 › アップデートでチャンネルを選びます。

更新: サイドバーの下に**アップデート**が表示されたらアプリから、または夜間に自動で行われます（設定 › アップデート）。手動の場合: `docker compose pull && docker compose up -d`。`FELIS_TAG` を固定するとアップデートは無効になります。

#### 自分でビルドする

```sh
git clone https://github.com/thx-42/felis.git && cd felis
docker compose -f compose.build.yaml up --build
```

### インスタンスを使う

- **外出先から**: felis はトンネルもプロキシも同梱しません。パスキーには HTTPS が必要です。Cloudflare Tunnel と Caddy の例: [docs/exposer.md](../exposer.md)（フランス語）。
- **パスキーを紛失したとき**: `docker compose exec felis pnpm admin:recovery-link`。
- **バックアップ**: すべての状態はボリューム `felis-data` にあります。
- サーバーは既定で `127.0.0.1` のみで待ち受けます。`spawner` コンテナは Docker ソケットをマウントします。コンピューターを作れるのが `spawner` だけなのはそのためです。

## アーキテクチャ

```
apps/server      Hono: API, auth, runs
apps/web         React, Vite, TanStack Router / Query, Tailwind
apps/spawner     Docker と対話する唯一のプロセス
packages/shared  zod
docker/computer  エージェントのデスクトップイメージ
data/            felis.db, agents/, vault.key
```

全面的に TypeScript（Node 26 が `.ts` を直接実行）、Drizzle 経由の SQLite、Better Auth、Vercel AI SDK、あらゆる境界で zod。基本方針は [docs/charpente.md](../charpente.md)、その理由は [docs/decisions.md](../decisions.md) にあります（フランス語）。

## 開発

前提: Node ≥ 26、pnpm。

```sh
pnpm install
pnpm dev          # サーバーとフロント
pnpm check        # フォーマット、lint、型、ファイルサイズ、テスト
pnpm test:browser # Chromium での通しシナリオ
```

リポジトリのルールは [AGENTS.md](../../AGENTS.md) にあります。

## ライセンス

Felis は [GNU AGPL バージョン 3](../../LICENSE) のフリーソフトウェアです。仕事での利用、閲覧、改変は自由です。
改変版をネットワーク経由も含めて他の人に提供する場合は、そのソースコードを同じライセンスで公開してください。
独自のライセンスを持つ Claude Agent SDK には[追加の許可](../../LICENSE-EXCEPTION.md)を設けています。
