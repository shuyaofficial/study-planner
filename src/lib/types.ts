export interface Chapter {
  title: string
  startPage: number
  endPage: number
}

export interface Material {
  id: string
  name: string
  pageCount: number
  chapters: Chapter[]
  createdAt: number
  // 取り込み元。'pdf'=ブラウザでPDF解析（既定・省略時も pdf 扱い）、
  // 'ocr-index'=スキャンPDFのOCR索引(_index)からインポート。
  source?: 'pdf' | 'ocr-index'
  // ローカルCLIモードでの再同期用: 本フォルダの絶対パス（ブリッジ直読み時のみ設定）。
  sourceDir?: string
}

export interface PageText {
  materialId: string
  pageNumber: number
  text: string
  // OCR索引由来で、文字が少なく図・表が主体のページ（manifest の low_text）。
  // 画像を直接AIに見せる(Vision)判断や、UIの「図中心」表示に使う。
  lowText?: boolean
}

// スキャンPDFのOCR索引ページ画像。Vision補完用（v3で追加・任意）。
export interface PageImage {
  materialId: string
  pageNumber: number
  jpegBase64: string // data部のみ（"data:image/jpeg;base64," プレフィックスは付けない）
}

export interface PlanItem {
  id: string
  date: string // YYYY-MM-DD
  round: number // 1始まり
  startPage: number
  endPage: number
  chapterTitles: string[]
  minutes: number
  done: boolean
}

export interface Plan {
  id: string
  materialId: string
  startDate: string
  totalDays: number
  rounds: number
  minutesPerDay: number
  studyDaysPerWeek: number
  items: PlanItem[]
  createdAt: number
}

export type SessionKind = 'chat' | 'analysis'

export interface ChatSession {
  id: string
  materialId: string | null
  title: string
  model: string
  kind: SessionKind
  createdAt: number
  updatedAt: number
}

export interface ChatMessage {
  id: string
  sessionId: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

/* --- 演習（10問高速回転ループ勉強法） --- */

// 演習コース: 1資格・1問題集ぶんのメタ（PDF不要、ユーザー入力）
export interface DrillCourse {
  id: string
  name: string // 資格名/教材名 例「基本情報 午前」
  totalProblems: number // 総問題数 例 700
  rounds: number // 周回数 例 2
  batchSize: number // 1バッチの問題数（既定10）
  createdAt: number
  updatedAt: number
  goalDate: string | null // 目標完了日 YYYY-MM-DD
  studyDaysPerWeek: number // 1-7（既定7）
  minutesPerProblem: number | null // 採用ペース（分/問）。未計測は null
}

// バッチ = フライホイール1周（既定10問）の実行単位
export interface DrillBatch {
  id: string
  courseId: string
  round: number // 1始まり
  batchNumber: number // コース内の通し番号（1始まり）
  startProblemIndex: number // このバッチ先頭の問題番号（コース内通し・1始まり）
  startedAt: number
  finishedAt: number | null // テストフェーズ完了時刻。未完了は null
  elapsedMs: number // バッチ全体の実測時間（ペース算出用）
  status: 'input' | 'testing' | 'done'
}

// 1問の記録
export interface DrillProblem {
  id: string
  batchId: string
  courseId: string // 集計クエリ短縮のため非正規化で保持
  indexInBatch: number // 0..batchSize-1
  problemText: string // ユーザーが貼り付けた問題文＋選択肢＋（あれば）解説
  aiExplanation: string // AI解説（インプットフェーズで取得）
  understood: boolean // インプットで「理解した」チェック
  correct: boolean | null // テストフェーズの ○=true / ×=false / 未実施=null
  answeredAt: number | null
}
