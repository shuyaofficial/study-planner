# DESIGN.md — 学習手帳 (study-planner)

## コンセプト

カービィ風「ぷにまる」。可愛い・ふわっと・パステルピンク。
勉強という重くなりがちな行為を、丸くやわらかいトーンで自己肯定感を上げながら続けられるように。
テンプレ的な硬いダッシュボード感や暗いUIは使わない。ライトテーマ単一。

## カラー（CSS変数 = src/styles/tokens.css が実体）

| トークン | 値 | 用途 |
|---|---|---|
| `--paper` | `#FFF4FA` | 背景（うすいピンク） |
| `--paper-raised` | `#FFFFFF` | カード面 |
| `--paper-alt` | `#FFE9F4` | サブ背景（縞・区切り等） |
| `--ink` | `#5A3D52` | 本文テキスト（マルーン寄りの濃い紫） |
| `--ink-soft` | `#A67E97` | 補足テキスト |
| `--rule` | `#FFD3E8` | 罫線・境界（やわらかいピンク） |
| `--indigo` | `#FF9ED2` | アクセント＝ぷにピンク。リンク・主ボタン・進捗 |
| `--indigo-hover` | `#FF86C6` | アクセントのホバー |
| `--indigo-soft` | `#FFE9F4` | アクセントの淡背景 |
| `--brand-ink` | `#5A3D52` | ピンク面の上のテキスト色（白は低コントラストなため） |
| `--accent-cyan` | `#A0E7FF` | サブアクセント（涼しい差し色） |
| `--accent-yellow` | `#FFF3A0` | サブアクセント（淡黄） |
| `--marker` | `#FFF3A0` | 達成・ハイライト（淡黄） |
| `--red-pen` | `#EF4444` | 苦手・警告・削除 |
| `--red-pen-soft` | `#FEE2E2` | 赤の淡背景 |
| `--ok` | `#10B981` | 成功・完了の補助色 |
| `--warn` | `#F59E0B` | 注意の補助色 |
| `--info` | `#3B82F6` | 情報の補助色 |

色は装飾でなく意味で使う: ピンク（`--indigo`）=行動/進行、淡黄（`--accent-yellow` / `--marker`）=達成・◯の祝福、
赤ペン（`--red-pen`）=苦手/×/警告。

## タイポグラフィ

- 見出し: 丸ゴシック系 `"Hiragino Maru Gothic ProN", "Yu Gothic Rounded", "Hiragino Sans", system-ui, sans-serif`（`--font-serif`）、太さ800でぷっくり感を出す。
- 本文/UI: `-apple-system, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif`（`--font-sans`）。
- 外部フォント読込なし（性能・CSP優先）。
- スケール: 見出しは `clamp()` で流動。本文 15–16px。数字（ページ数・分）は tabular-nums。

## レイアウト原則

- 最大幅 880px 中央寄せ。1カラム基調、余白は `--space-*` トークンでリズムを付ける（均一パディング禁止）。
- 「今日の学習」は台紙より一段浮いたカード＋周回リング（SVG）を主役に。
- 表は罫線ノート風のまま踏襲: 横罫のみ、縦罫なし、行ホバーで `--indigo-soft`、本日行は `--marker`（淡黄）。
- チャットは対談風: 話者ラベル（あなた/AI）＋左罫線で区切る。左罫線は丸みを帯びさせ（`border-radius`）、
  ピンクの上でも硬く見えないようにする。
- 空状態には必ず一文の案内＋次の行動ボタンを置く。

## 角丸・影

- 角丸: ボタン `--radius-btn`（16px）、カード `--radius-card`（22px）、大きい面 `--radius-lg`（32px）、
  ピル型（タブナビ等）`--radius-pill`（999px）。全体的に大きめの角丸で「ぷにっ」とした質感を作る。
- 影は2種: `--shadow-card`（浮き上がるソフトなドロップシャドウ、カード・ボタンホバー用）、
  `--shadow-deep`（より強調したい要素用）。どちらも黒でなくピンクを帯びた影にして硬くしない。

## インタラクション・モーション

- hover/focus は必ず設計する: ボタンはホバーで軽く浮き（`translateY(-2px)` + `--shadow-card`）、
  押下で沈み込む（`translateY(1px)`）。跳ねるような弾力を感じる動きだが、reduced-motion環境では静止。
- モーションは transform/opacity のみ。150–300ms、`--ease-out`。
- `prefers-reduced-motion: reduce` を尊重し、トランジション/アニメーションを無効化する。
- フォーカスリングは `--indigo` 3px、offset 2px。

## コンポーネント規約

- タブナビはピル形状: 非アクティブは `--ink-soft` テキスト、アクティブは `--indigo` 背景 + `--brand-ink` テキスト。
- ボタン(`.btn`)は塗りピンク背景 + `--brand-ink` テキスト（白文字は使わない。コントラスト不足のため）。
  `.btn-ghost` / `.btn-danger` はそれぞれ `--indigo` / `--red-pen` のアウトライン調。
- チェックボックスは手帳のチェック欄風だが少し大きめ 22px、`accent-color: --indigo`。
- 空状態には必ず一文の案内＋次の行動ボタンを置く。
- ライトテーマのみ（ダークモード既定は採用しない）。
