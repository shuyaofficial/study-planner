import type { Chapter, PlanItem } from '../../lib/types'

export interface ScheduleParams {
  pageCount: number
  chapters: Chapter[]
  startDate: string // YYYY-MM-DD
  totalDays: number
  rounds: number
  minutesPerDay: number
  studyDaysPerWeek: number // 1-7
}

const ROUND_DECAY = 0.5 // 後の周回ほど速く回す（時間配分を半減させていく）
const SNAP_RATIO = 0.25 // 1日分ページ数の25%以内に章境界があれば区切りを章末に合わせる

export function formatDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  return formatDate(date)
}

export function todayStr(): string {
  return formatDate(new Date())
}

/** 期間内の学習日を週あたり日数で均等に間引いて列挙する */
export function studyDates(startDate: string, totalDays: number, daysPerWeek: number): string[] {
  const dates: string[] = []
  for (let i = 0; i < totalDays; i++) {
    const before = Math.floor((i * daysPerWeek) / 7)
    const after = Math.floor(((i + 1) * daysPerWeek) / 7)
    if (after > before) {
      dates.push(addDays(startDate, i))
    }
  }
  return dates
}

/** 周回ごとの時間配分（幾何級数を正規化。3周なら約 57% / 29% / 14%） */
export function roundWeights(rounds: number): number[] {
  const raw = Array.from({ length: rounds }, (_, k) => ROUND_DECAY ** k)
  const sum = raw.reduce((a, b) => a + b, 0)
  return raw.map((w) => w / sum)
}

/** 学習日を周回に配分する（各周回に最低1日、端数は前の周回から調整） */
export function allocateDays(totalStudyDays: number, rounds: number): number[] {
  if (totalStudyDays < rounds) {
    throw new Error(
      `学習日数（${totalStudyDays}日）が周回数（${rounds}周）より少ないため計画を作れません。期間を延ばすか周回数を減らしてください。`,
    )
  }
  const weights = roundWeights(rounds)
  const allocated = weights.map((w) => Math.max(1, Math.round(totalStudyDays * w)))
  let diff = totalStudyDays - allocated.reduce((a, b) => a + b, 0)
  // 丸め誤差は配分の大きい周回から順に吸収する。
  // 停止性: diff>0 は毎回減る。diff<0 になり得るのは丸めで超過した場合のみで、
  // そのとき allocated>1 の周回が必ず存在する（全て1なら合計=rounds<=totalStudyDays で diff>=0）。
  let index = 0
  while (diff !== 0) {
    const target = index % rounds
    if (diff > 0) {
      allocated[target] += 1
      diff -= 1
    } else if (allocated[target] > 1) {
      allocated[target] -= 1
      diff += 1
    }
    index += 1
  }
  return allocated
}

function chapterTitlesFor(chapters: Chapter[], startPage: number, endPage: number): string[] {
  return chapters
    .filter((c) => c.startPage <= endPage && c.endPage >= startPage)
    .map((c) => c.title)
}

/** 1周分をd日に分割する。章の切れ目が近ければそこに区切りを合わせる */
export function splitRoundPages(
  pageCount: number,
  days: number,
  chapters: Chapter[],
): Array<{ startPage: number; endPage: number }> {
  const chapterEnds = chapters.map((c) => c.endPage).filter((p) => p > 0 && p < pageCount)
  const tolerance = Math.max(1, Math.ceil((pageCount / days) * SNAP_RATIO))

  const boundaries: number[] = []
  let previous = 0
  for (let j = 1; j < days; j++) {
    const ideal = Math.round((pageCount * j) / days)
    let boundary = ideal
    let bestDistance = tolerance + 1
    for (const end of chapterEnds) {
      const distance = Math.abs(end - ideal)
      if (distance <= tolerance && distance < bestDistance && end > previous) {
        boundary = end
        bestDistance = distance
      }
    }
    boundary = Math.min(Math.max(boundary, previous + 1), pageCount - (days - j))
    boundaries.push(boundary)
    previous = boundary
  }

  const result: Array<{ startPage: number; endPage: number }> = []
  let start = 1
  for (const boundary of boundaries) {
    result.push({ startPage: start, endPage: boundary })
    start = boundary + 1
  }
  result.push({ startPage: start, endPage: pageCount })
  return result
}

export function generateSchedule(params: ScheduleParams): PlanItem[] {
  if (params.pageCount < 1) throw new Error('ページ数が不正です。')
  if (params.rounds < 1) throw new Error('周回数は1以上にしてください。')
  if (params.totalDays < 1) throw new Error('期間は1日以上にしてください。')

  const dates = studyDates(params.startDate, params.totalDays, params.studyDaysPerWeek)
  const daysPerRound = allocateDays(dates.length, params.rounds)

  const items: PlanItem[] = []
  let dateIndex = 0
  for (let round = 1; round <= params.rounds; round++) {
    // 1日1ページが下限なので、割当日数がページ数を超える周回は日数側を切り詰める。
    // 余った日付は次の周回が前倒しで使う（計画が早く終わる分には問題ない）。
    const days = Math.min(daysPerRound[round - 1], params.pageCount)
    const spans = splitRoundPages(params.pageCount, days, params.chapters)
    for (const span of spans) {
      items.push({
        id: crypto.randomUUID(),
        date: dates[dateIndex],
        round,
        startPage: span.startPage,
        endPage: span.endPage,
        chapterTitles: chapterTitlesFor(params.chapters, span.startPage, span.endPage),
        minutes: params.minutesPerDay,
        done: false,
      })
      dateIndex += 1
    }
  }
  return items
}

/**
 * リスケ: 完了済みはそのまま残し、未完了の範囲を fromDate 以降の学習日に振り直す。
 * 範囲の粒度（1日分の量）は変えず、日付だけを付け替える。
 */
export function reschedule(
  items: PlanItem[],
  fromDate: string,
  studyDaysPerWeek: number,
): PlanItem[] {
  const pending = items.filter((item) => !item.done)
  if (pending.length === 0) return items

  // 未完了数に対して十分な長さの学習日リストを作る
  const neededCalendarDays = Math.ceil((pending.length * 7) / studyDaysPerWeek) + 7
  const dates = studyDates(fromDate, neededCalendarDays, studyDaysPerWeek)

  let pendingIndex = 0
  return items.map((item) => {
    if (item.done) return item
    const next = { ...item, date: dates[pendingIndex] }
    pendingIndex += 1
    return next
  })
}

export function progressOf(items: PlanItem[]): { done: number; total: number; ratio: number } {
  const done = items.filter((i) => i.done).length
  return { done, total: items.length, ratio: items.length === 0 ? 0 : done / items.length }
}
