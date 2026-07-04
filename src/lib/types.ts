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
}

export interface PageText {
  materialId: string
  pageNumber: number
  text: string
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
