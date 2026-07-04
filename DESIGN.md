# DESIGN.md — 学習手帳 (study-planner)

## コンセプト

「紙のノート × 編集誌」。教材と向き合う静かな机の上。
テンプレ的なカードグリッドやダークモード既定は使わない。ライトテーマ単一。

## カラー（CSS変数 = src/styles/tokens.css が実体）

| トークン | 値 | 用途 |
|---|---|---|
| `--paper` | `oklch(97.5% 0.008 95)` | 背景（生成り紙） |
| `--paper-raised` | `oklch(99% 0.005 95)` | カード面 |
| `--ink` | `oklch(24% 0.015 75)` | 本文テキスト |
| `--ink-soft` | `oklch(45% 0.012 75)` | 補足テキスト |
| `--rule` | `oklch(88% 0.01 90)` | 罫線・境界 |
| `--indigo` | `oklch(42% 0.085 265)` | アクセント＝藍。リンク・主ボタン・進捗 |
| `--indigo-soft` | `oklch(93% 0.02 265)` | 藍の淡背景 |
| `--marker` | `oklch(90% 0.12 95)` | 蛍光マーカー黄。完了・ハイライト |
| `--red-pen` | `oklch(52% 0.17 25)` | 赤ペン。苦手・警告・削除 |

色は装飾でなく意味で使う: 藍=行動/進行、マーカー黄=達成、赤ペン=注意/苦手。

## タイポグラフィ

- 見出し: 明朝系 `"Hiragino Mincho ProN", "Yu Mincho", Georgia, serif`（`--font-serif`）
- 本文/UI: `-apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif`（`--font-sans`）
- 外部フォント読込なし（性能・CSP優先）。
- スケール: 見出しは `clamp()` で流動。本文 15–16px。数字（ページ数・分）は tabular-nums。

## レイアウト原則

- 最大幅 880px 中央寄せ。1カラム基調、余白は `--space-*` トークンでリズムを付ける（均一パディング禁止）。
- 「今日の範囲」は台紙より一段浮いた見出しカード＋周回リング（SVG）を主役に。
- 表は罫線ノート風: 横罫のみ、縦罫なし、行ホバーで `--indigo-soft`。
- チャット吹き出しは使わない。編集誌の対談風: 話者ラベル（あなた/AI）＋左罫線で区切る。

## インタラクション

- hover/focus は必ず設計する: ボタンは沈み込み(translateY 1px)、フォーカスリングは `--indigo` 2px。
- モーションは transform/opacity のみ。150–300ms、`--ease-out`。
- reduced-motion 尊重（`prefers-reduced-motion` でトランジション削除）。

## コンポーネント規約

- 角丸: カード 10px、ボタン 8px、入力 8px（`--radius-*`）。影は1種のみ `--shadow-card`（薄く広く）。
- チェックボックスは手帳のチェック欄風（大きめ 20px、完了で `--marker` 背景＋取り消し線）。
- 空状態には必ず一文の案内＋次の行動ボタンを置く。
