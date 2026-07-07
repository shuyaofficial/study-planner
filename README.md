# 学習手帳 — Study Planner

教材PDFから日割りの学習計画を自動生成し、教材の内容を踏まえたAIチャットで学習をサポートする個人用アプリ。

**公開URL**: https://shuyaofficial.github.io/study-planner/

## 特徴

- **PDF解析 → 学習計画の自動生成** — 教材PDFをアップロードすると、ページ数・目次・本文をブラウザ内で解析。目標期間・周回数・1日の学習時間から日割りスケジュールを決定論的に生成する（AI不要・再現可能）。周回には重み付けあり（後の周回ほど速く回す）。遅れたら未完了分だけ今日以降にリスケ可能。
- **演習（10問メソッド）** — 問題集を「問題数ベース」で高速に回すモード（PDF不要）。初見の問題を解かずにAIへ定型プロンプトで解説させ、10問ずつ○×テスト。バッチ実測から**逆算で1日のノルマ・完了予定日**を算出し、正答率リング・連続日数・苦手復習のダッシュボードで自己肯定感を可視化。定型指示（AI家庭教師）は設定タブで編集可能。
- **学習サポートチャット** — 「今日の範囲」の教材テキストをコンテキストに持つAIと対話。解説・小テスト・要点まとめのクイックアクション付き。prompt caching で連続チャットのAPIコストを抑制。
- **スキャンPDF対応（OCR索引の取り込み）** — 文字レイヤーの無い画像PDFは自動検出して警告。オフラインOCRで作った索引を「OCR索引をインポート」で取り込むと、通常教材と同じくチャット・演習・計画で使える。ローカルはブリッジがフォルダを直読み、公開版は `scripts/emit-study-bundle.py` のバンドルファイル。図中心ページはAPI方式の「図も送る」でページ画像を直接Claudeへ（Vision）。詳細 [docs/スキャンPDFの取り込み.md](docs/スキャンPDFの取り込み.md)。
- **対話ログの自動保存** — 全チャットをタイムスタンプ付きでブラウザ内（IndexedDB）に保存。検索・JSONエクスポート/インポート・**苦手分野のAI分析**に対応。
- **PWA** — スマホのホーム画面に追加可能。計画・ログの閲覧はオフラインでも動く（チャットのみオンライン必須）。

## プライバシーとデータの扱い

すべてブラウザ内で完結する構成（サーバーなし）:

| データ | 保存場所 | 外部送信 |
|---|---|---|
| 教材PDF・抽出テキスト | 端末のIndexedDB | チャット時に**参照範囲の抜粋のみ** api.anthropic.com へ |
| 学習計画・チャットログ | 端末のIndexedDB | なし |
| 演習の記録（問題文・AI解説・○×・時間） | 端末のIndexedDB | AI解説を頼むときの**問題文のみ** api.anthropic.com へ |
| Anthropic APIキー | 端末のlocalStorage | api.anthropic.com へのみ（BYOK方式） |

- APIキーはリポジトリ・ホスティング側には一切保存されない。共有端末では保存しないこと。
- ブラウザのサイトデータを消すと全データが消えるため、ログは定期的にJSONエクスポート推奨。

## 使い方

📖 **[使い方ガイド（Web版・manual.html）](https://shuyaofficial.github.io/study-planner/manual.html)** にセットアップから毎日の使い方・演習（10問メソッド）・FAQまでまとめてあります。配布・印刷向けの **Word版は [`docs/学習手帳_使い方ガイド.docx`](docs/学習手帳_使い方ガイド.docx)**。

AIへの接続は2方式:

| 方式 | 使う場所 | 費用 | 設定 |
|---|---|---|---|
| **A. Anthropic APIキー** | 公開URL・スマホ | API従量課金 | 設定タブにキーを登録 |
| **B. ローカルCLI（サブスク）** | 自分のMac | 追加費用なし（Claude Pro/Max枠内） | `npm run local` → 設定タブで「ローカルCLI」 |

### B. ローカルCLIモードの仕組み

```
ブラウザ(学習手帳) ── POST /chat（同一オリジン） ──▶ local-bridge/server.mjs
                                                        └─ claude -p --output-format stream-json（サブスク認証）
```

- `npm run local` がビルド済みアプリの配信と `/chat` ブリッジを 127.0.0.1:8788 で起動
- ブリッジが claude CLI をヘッドレス実行し、応答をストリーミングで返す（APIキー不要）
- 127.0.0.1バインドのみ・外部公開なし。claude CLI に未ログインの場合は一度 `claude` を起動してログインしておく

## 開発

```bash
npm install
npm run dev      # 開発サーバー
npm test         # vitest（計画アルゴリズム・コンテキスト構築・DB層）
npm run build    # 型チェック + 本番ビルド
```

- スタック: React 19 + Vite + TypeScript / pdfjs-dist / @anthropic-ai/sdk（ブラウザ直叩き）/ idb / react-markdown
- デザイン方針は [DESIGN.md](DESIGN.md) を参照
- `main` へ push すると GitHub Actions が test → build → GitHub Pages デプロイを実行

## フォルダ構成（どれがアプリ？）

「アプリ本体 / 設定 / 自動生成 / ドキュメント」の全体地図は **[docs/フォルダ構成.md](docs/フォルダ構成.md)** に非エンジニア向けにまとめてあります。要点:

| 種別 | 場所 |
|---|---|
| 🟢 アプリ本体 | `src/`・`index.html`・`public/`・`local-bridge/` |
| ⚙️ 設定（基本触らない） | `package.json`・`vite.config.ts`・`tsconfig*.json`・`.oxlintrc.json`・`.github/` |
| 🤖 自動生成（触らない） | `node_modules/`・`dist/` |
| 📄 ドキュメント | `README.md`・`DESIGN.md`・`docs/`・`public/manual.html` |

> Vite の都合上、`package.json` や `src/` などの主要ファイルは**ルート直下必須**（サブフォルダに移すとビルド・公開が壊れる）。

### src/ の中身

```
src/
├── App.tsx                  # ハッシュベースのタブ切替（計画/教材/演習/チャット/ログ/設定）
├── features/
│   ├── planner/             # 計画生成アルゴリズム(schedule.ts)・スケジュールUI
│   ├── materials/           # PDFアップロード・pdf.jsによる解析
│   ├── drill/               # 演習（10問メソッド）: 逆算スケジューラ・正答率ダッシュボード
│   ├── chat/                # ストリーミングチャット・教材コンテキスト構築
│   ├── logs/                # ログ閲覧・エクスポート・苦手分析
│   └── settings/            # APIキー・モデル・AI家庭教師（演習ペルソナ）設定
└── lib/                     # IndexedDB層(db.ts)・Anthropicクライアント(anthropic.ts)・型(types.ts)
```
