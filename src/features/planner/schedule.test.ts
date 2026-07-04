import { describe, expect, it } from 'vitest'
import type { Chapter, PlanItem } from '../../lib/types'
import {
  addDays,
  allocateDays,
  generateSchedule,
  progressOf,
  reschedule,
  roundWeights,
  splitRoundPages,
  studyDates,
} from './schedule'

describe('studyDates', () => {
  it('週7日なら期間内の全日を返す', () => {
    const dates = studyDates('2026-07-01', 10, 7)
    expect(dates).toHaveLength(10)
    expect(dates[0]).toBe('2026-07-01')
    expect(dates[9]).toBe('2026-07-10')
  })

  it('週5日なら期間内で約5/7に間引かれる', () => {
    const dates = studyDates('2026-07-01', 14, 5)
    expect(dates).toHaveLength(10)
  })

  it('月末をまたいでも正しい日付を返す', () => {
    expect(addDays('2026-07-31', 1)).toBe('2026-08-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('roundWeights', () => {
  it('合計が1になる', () => {
    for (const rounds of [1, 2, 3, 5]) {
      const sum = roundWeights(rounds).reduce((a, b) => a + b, 0)
      expect(sum).toBeCloseTo(1)
    }
  })

  it('後の周回ほど配分が小さい', () => {
    const weights = roundWeights(3)
    expect(weights[0]).toBeGreaterThan(weights[1])
    expect(weights[1]).toBeGreaterThan(weights[2])
  })
})

describe('allocateDays', () => {
  it('配分の合計が学習日数と一致する', () => {
    for (const [total, rounds] of [
      [30, 3],
      [21, 2],
      [10, 4],
      [7, 7],
    ]) {
      const allocated = allocateDays(total, rounds)
      expect(allocated.reduce((a, b) => a + b, 0)).toBe(total)
      expect(allocated.every((d) => d >= 1)).toBe(true)
    }
  })

  it('学習日数が周回数より少なければエラー', () => {
    expect(() => allocateDays(2, 3)).toThrow(/学習日数/)
  })
})

describe('splitRoundPages', () => {
  it('全ページを漏れなく連続してカバーする', () => {
    const spans = splitRoundPages(100, 7, [])
    expect(spans[0].startPage).toBe(1)
    expect(spans[spans.length - 1].endPage).toBe(100)
    for (let i = 1; i < spans.length; i++) {
      expect(spans[i].startPage).toBe(spans[i - 1].endPage + 1)
    }
  })

  it('近くの章境界に区切りを合わせる', () => {
    const chapters: Chapter[] = [
      { title: '1章', startPage: 1, endPage: 52 },
      { title: '2章', startPage: 53, endPage: 100 },
    ]
    // 理想区切りは50。章末52が許容範囲内なので52に吸着する
    const spans = splitRoundPages(100, 2, chapters)
    expect(spans[0].endPage).toBe(52)
    expect(spans[1].startPage).toBe(53)
  })
})

describe('generateSchedule', () => {
  const chapters: Chapter[] = [
    { title: '基礎', startPage: 1, endPage: 40 },
    { title: '応用', startPage: 41, endPage: 100 },
  ]

  it('各周回が全ページをカバーする', () => {
    const items = generateSchedule({
      pageCount: 100,
      chapters,
      startDate: '2026-07-01',
      totalDays: 30,
      rounds: 3,
      minutesPerDay: 120,
      studyDaysPerWeek: 7,
    })
    for (const round of [1, 2, 3]) {
      const roundItems = items.filter((i) => i.round === round)
      expect(roundItems[0].startPage).toBe(1)
      expect(roundItems[roundItems.length - 1].endPage).toBe(100)
    }
    // 日付は単調増加
    const dates = items.map((i) => i.date)
    expect([...dates].sort()).toEqual(dates)
    // idは全項目で一意（Reactのkey・完了トグルに使う）
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length)
    // 1周目が最も日数を使う
    const counts = [1, 2, 3].map((r) => items.filter((i) => i.round === r).length)
    expect(counts[0]).toBeGreaterThan(counts[1])
    expect(counts[1]).toBeGreaterThanOrEqual(counts[2])
  })

  it('章タイトルが範囲に対応して付く', () => {
    const items = generateSchedule({
      pageCount: 100,
      chapters,
      startDate: '2026-07-01',
      totalDays: 10,
      rounds: 1,
      minutesPerDay: 60,
      studyDaysPerWeek: 7,
    })
    expect(items[0].chapterTitles).toContain('基礎')
    expect(items[items.length - 1].chapterTitles).toContain('応用')
  })

  it('ページ数より学習日数が多い周回は日数を切り詰める', () => {
    const items = generateSchedule({
      pageCount: 5,
      chapters: [],
      startDate: '2026-07-01',
      totalDays: 30,
      rounds: 2,
      minutesPerDay: 60,
      studyDaysPerWeek: 7,
    })
    for (const round of [1, 2]) {
      expect(items.filter((i) => i.round === round).length).toBeLessThanOrEqual(5)
    }
  })
})

describe('reschedule', () => {
  const base: PlanItem[] = [
    { id: 'a', date: '2026-07-01', round: 1, startPage: 1, endPage: 10, chapterTitles: [], minutes: 60, done: true },
    { id: 'b', date: '2026-07-02', round: 1, startPage: 11, endPage: 20, chapterTitles: [], minutes: 60, done: false },
    { id: 'c', date: '2026-07-03', round: 1, startPage: 21, endPage: 30, chapterTitles: [], minutes: 60, done: false },
  ]

  it('完了済みはそのまま、未完了は今日以降に振り直す', () => {
    const result = reschedule(base, '2026-07-10', 7)
    expect(result[0]).toEqual(base[0])
    expect(result[1].date).toBe('2026-07-10')
    expect(result[2].date).toBe('2026-07-11')
    // 範囲は変わらない
    expect(result[1].startPage).toBe(11)
    expect(result[2].endPage).toBe(30)
  })

  it('元の配列を変更しない（イミュータブル）', () => {
    const snapshot = JSON.parse(JSON.stringify(base)) as PlanItem[]
    reschedule(base, '2026-07-10', 7)
    expect(base).toEqual(snapshot)
  })

  it('全部完了していればそのまま返す', () => {
    const allDone = base.map((i) => ({ ...i, done: true }))
    expect(reschedule(allDone, '2026-07-10', 7)).toEqual(allDone)
  })
})

describe('progressOf', () => {
  it('完了率を返す', () => {
    const items: PlanItem[] = [
      { id: 'a', date: '2026-07-01', round: 1, startPage: 1, endPage: 10, chapterTitles: [], minutes: 60, done: true },
      { id: 'b', date: '2026-07-02', round: 1, startPage: 11, endPage: 20, chapterTitles: [], minutes: 60, done: false },
    ]
    expect(progressOf(items)).toEqual({ done: 1, total: 2, ratio: 0.5 })
    expect(progressOf([]).ratio).toBe(0)
  })
})
