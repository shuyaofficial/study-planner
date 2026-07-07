import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrillBatch, DrillProblem } from '../../lib/types'
import { correctRate, paceTrend, perBatchRate, streak, totalDrilled } from './stats'

function makeProblem(overrides: Partial<DrillProblem>): DrillProblem {
  return {
    id: 'p1',
    batchId: 'b1',
    courseId: 'c1',
    indexInBatch: 0,
    problemText: '',
    aiExplanation: '',
    understood: true,
    correct: null,
    answeredAt: null,
    ...overrides,
  }
}

function makeBatch(overrides: Partial<DrillBatch>): DrillBatch {
  return {
    id: 'b1',
    courseId: 'c1',
    round: 1,
    batchNumber: 1,
    startProblemIndex: 1,
    startedAt: 0,
    finishedAt: 1,
    elapsedMs: 10 * 60_000,
    status: 'done',
    ...overrides,
  }
}

describe('totalDrilled', () => {
  it('correctがnullでない問題数を数える', () => {
    const problems = [
      makeProblem({ id: 'a', correct: true }),
      makeProblem({ id: 'b', correct: false }),
      makeProblem({ id: 'c', correct: null }),
    ]
    expect(totalDrilled(problems)).toBe(2)
  })
})

describe('correctRate', () => {
  it('nullを無視して正答率を計算する', () => {
    const problems = [
      makeProblem({ id: 'a', correct: true }),
      makeProblem({ id: 'b', correct: true }),
      makeProblem({ id: 'c', correct: false }),
      makeProblem({ id: 'd', correct: null }),
    ]
    expect(correctRate(problems)).toBeCloseTo(2 / 3)
  })

  it('空配列は0を返す', () => {
    expect(correctRate([])).toBe(0)
  })

  it('全て未採点なら0を返す', () => {
    const problems = [makeProblem({ id: 'a', correct: null })]
    expect(correctRate(problems)).toBe(0)
  })

  it('範囲は0から1の間に収まる', () => {
    const allCorrect = [makeProblem({ id: 'a', correct: true })]
    const allWrong = [makeProblem({ id: 'a', correct: false })]
    expect(correctRate(allCorrect)).toBe(1)
    expect(correctRate(allWrong)).toBe(0)
  })
})

describe('perBatchRate', () => {
  it('batchNumber順に各バッチの正答率を返す', () => {
    const batches = [
      makeBatch({ id: 'b2', batchNumber: 2 }),
      makeBatch({ id: 'b1', batchNumber: 1 }),
    ]
    const problems = [
      makeProblem({ id: 'p1', batchId: 'b1', correct: true }),
      makeProblem({ id: 'p2', batchId: 'b1', correct: false }),
      makeProblem({ id: 'p3', batchId: 'b2', correct: true }),
      makeProblem({ id: 'p4', batchId: 'b2', correct: true }),
    ]
    expect(perBatchRate(batches, problems)).toEqual([0.5, 1])
  })

  it('未完了バッチは含めない', () => {
    const batches = [
      makeBatch({ id: 'b1', batchNumber: 1, status: 'done' }),
      makeBatch({ id: 'b2', batchNumber: 2, status: 'testing' }),
    ]
    const problems = [makeProblem({ id: 'p1', batchId: 'b1', correct: true })]
    expect(perBatchRate(batches, problems)).toEqual([1])
  })
})

describe('paceTrend', () => {
  it('完了済みバッチの分/問をbatchNumber順に返す', () => {
    const batches = [
      makeBatch({ id: 'b2', batchNumber: 2, elapsedMs: 20 * 60_000 }),
      makeBatch({ id: 'b1', batchNumber: 1, elapsedMs: 10 * 60_000 }),
    ]
    expect(paceTrend(batches, 10)).toEqual([1, 2])
  })

  it('未完了バッチは含めない', () => {
    const batches = [
      makeBatch({ id: 'b1', batchNumber: 1, status: 'done', elapsedMs: 10 * 60_000 }),
      makeBatch({ id: 'b2', batchNumber: 2, status: 'input', elapsedMs: 999 * 60_000 }),
    ]
    expect(paceTrend(batches, 10)).toEqual([1])
  })
})

describe('streak', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('今日と昨日に実績があれば2を返す', () => {
    const now = new Date(2026, 6, 7, 12, 0, 0).getTime() // 2026-07-07 12:00 local
    vi.setSystemTime(now)
    const oneDayMs = 24 * 60 * 60 * 1000
    const batches = [
      makeBatch({ id: 'today', finishedAt: now }),
      makeBatch({ id: 'yesterday', finishedAt: now - oneDayMs }),
    ]
    expect(streak(batches)).toBe(2)
  })

  it('日付をまたいで連続していなければそこで打ち切る', () => {
    const now = new Date(2026, 6, 7, 12, 0, 0).getTime()
    vi.setSystemTime(now)
    const oneDayMs = 24 * 60 * 60 * 1000
    const batches = [
      makeBatch({ id: 'today', finishedAt: now }),
      // 2日前のみ（昨日は無し）→ 連続は途切れているので今日の1日のみ
      makeBatch({ id: 'twoDaysAgo', finishedAt: now - 2 * oneDayMs }),
    ]
    expect(streak(batches)).toBe(1)
  })

  it('今日実績が無ければ0を返す', () => {
    const now = new Date(2026, 6, 7, 12, 0, 0).getTime()
    vi.setSystemTime(now)
    const oneDayMs = 24 * 60 * 60 * 1000
    const batches = [makeBatch({ id: 'yesterday', finishedAt: now - oneDayMs })]
    expect(streak(batches)).toBe(0)
  })

  it('未完了バッチやfinishedAtがnullのものは無視する', () => {
    const now = new Date(2026, 6, 7, 12, 0, 0).getTime()
    vi.setSystemTime(now)
    const batches = [
      makeBatch({ id: 'notdone', status: 'testing', finishedAt: null }),
      makeBatch({ id: 'today', finishedAt: now }),
    ]
    expect(streak(batches)).toBe(1)
  })
})
