# 学習手帳 — Study Planner

教材PDFから日割りの学習計画を自動生成し、教材の内容を踏まえたAIチャットで学習をサポートする個人用アプリ。

**公開URL**: https://shuyaofficial.github.io/study-planner/

## 特徴

- **PDF解析 → 学習計画の自動生成** — 教材PDFをアップロードすると、ページ数・目次・本文をブラウザ内で解析。目標期間・周回数・1日の学習時間から日割りスケジュールを決定論的に生成する（AI不要・再現可能）。周回には重み付けあり（後の周回ほど速く回す）。遅れたら未完了分だけ今日以降にリスケ可能。
- **学習サポートチャット** — 「今日の範囲」の教材テキストをコンテキストに持つAIと対話。解説・小テスト・要点まとめのクイックアクション付き。prompt caching で連続チャットのAPIコストを抑制。
- **対話ログの自動保存** — 全チャットをタイムスタンプ付きでブラウザ内（IndexedDB）に保存。検索・JSONエクスポート/インポート・**苦手分野のAI分析**に対応。
- **PWA** — スマホのホーム画面に追加可能。計画・ログの閲覧はオフラインでも動く（チャットのみオンライン必須）。

## プライバシーとデータの扱い

すべてブラウザ内で完結する構成（サーバーなし）:

| データ | 保存場所 | 外部送信 |
|---|---|---|
| 教材PDF・抽出テキスト | 端末のIndexedDB | チャット時に**参照範囲の抜粋のみ** api.anthropic.com へ |
| 学習計画・チャットログ | 端末のIndexedDB | なし |
| Anthropic APIキー | 端末のlocalStorage | api.anthropic.com へのみ（BYOK方式） |

- APIキーはリポジトリ・ホスティング側には一切保存されない。共有端末では保存しないこと。
- ブラウザのサイトデータを消すと全データが消えるため、ログは定期的にJSONエクスポート推奨。

## 使い方

1. https://platform.claude.com/ でAnthropic APIキーを発行
2. アプリの**設定**タブでAPIキーを登録（モデルも選択可: Sonnet 5 / Haiku 4.5 / Opus 4.8）
3. **教材**タブで教材PDFを追加
4. **計画**タブで期間・周回数・1日の学習時間を入れて計画を生成
5. 毎日「今日の学習」を確認 → 完了したらチェック → わからない所は**チャット**へ
6. **ログ**タブで振り返り・苦手分析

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

## アーキテクチャ

```
src/
├── App.tsx                  # ハッシュベースのタブ切替
├── features/
│   ├── materials/           # PDFアップロード・pdf.jsによる解析
│   ├── planner/             # 計画生成アルゴリズム(schedule.ts)・スケジュールUI
│   ├── chat/                # ストリーミングチャット・教材コンテキスト構築
│   ├── logs/                # ログ閲覧・エクスポート・苦手分析
│   └── settings/            # APIキー・モデル設定
└── lib/                     # IndexedDB層(db.ts)・Anthropicクライアント(anthropic.ts)
```
