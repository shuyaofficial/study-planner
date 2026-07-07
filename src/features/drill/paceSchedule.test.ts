import { describe, expect, it } from 'vitest'
import type { DrillBatch } from '../../lib/types'
import {
  dailyMinutes,
  measurePace,
  projectedCompletionDate,
  REQUIRED_PER_DAY_UNAVAILABLE,
  requiredPerDay,
} from './paceSchedule'

function makeBatch(overrides: Partial<DrillBatch>): DrillBatch {
  return {
    id: 'b1',
    courseId: 'c1',
    round: 1,
    batchNumber: 1,
    startProblemIndex: 1,
    startedAt: 0,
    finishedAt: 1,
    elapsedMs: 5 * 60_000, // 5分
    status: 'done',
    ...overrides,
  }
}

describe('measurePace', () => {
  it('既知の実測時間から分/問の平均を算出する', () => {
    // 10問バッチ、elapsed=10分 → 1分/問
    const batches = [makeBatch({ elapsedMs: 10 * 60_000 })]
    expect(measurePace(batches, 10)).toBeCloseTo(1)
  })

  it('複数バッチの平均を取る', () => {
    const batches = [
      makeBatch({ id: 'b1', elapsedMs: 10 * 60_000 }), // 10問で10分 → 1分/問
      makeBatch({ id: 'b2', elapsedMs: 20 * 60_000 }), // 10問で20分 → 2分/問
    ]
    // 合計30分 / 合計20問 = 1.5分/問
    expect(measurePace(batches, 10)).toBeCloseTo(1.5)
  })

  it('1問あたり30分を超える外れ値バッチは除外する', () => {
    const normal = makeBatch({ id: 'b1', elapsedMs: 10 * 60_000 }) // 1分/問
    // 10問で310分 → 31分/問 は外れ値
    const outlier = makeBatch({ id: 'b2', elapsedMs: 310 * 60_000 })
    expect(measurePace([normal, outlier], 10)).toBeCloseTo(1)
  })

  it('未完了（status !== done）のバッチは除外する', () => {
    const done = makeBatch({ id: 'b1', elapsedMs: 10 * 60_000 })
    const testing = makeBatch({ id: 'b2', status: 'testing', elapsedMs: 999 * 60_000 })
    expect(measurePace([done, testing], 10)).toBeCloseTo(1)
  })

  it('elapsedMsが0以下のバッチは除外する', () => {
    const done = makeBatch({ id: 'b1', elapsedMs: 10 * 60_000 })
    const zero = makeBatch({ id: 'b2', elapsedMs: 0 })
    expect(measurePace([done, zero], 10)).toBeCloseTo(1)
  })

  it('有効なサンプルが無ければnullを返す', () => {
    const outlier = makeBatch({ elapsedMs: 999 * 60_000 })
    expect(measurePace([outlier], 10)).toBeNull()
    expect(measurePace([], 10)).toBeNull()
  })
})

describe('requiredPerDay', () => {
  it('学習日数で残り問題数を割って切り上げる', () => {
    // 2026-07-01〜2026-07-10 は9日間、週7日なら学習日9日
    expect(requiredPerDay(90, '2026-07-01', '2026-07-10', 7)).toBe(10)
  })

  it('週5日の間引きを考慮する', () => {
    // 2026-07-01〜2026-07-15 は14日間、週5日で学習日10日
    expect(requiredPerDay(50, '2026-07-01', '2026-07-15', 5)).toBe(5)
  })

  it('remainingが0以下なら0を返す', () => {
    expect(requiredPerDay(0, '2026-07-01', '2026-07-10', 7)).toBe(0)
    expect(requiredPerDay(-5, '2026-07-01', '2026-07-10', 7)).toBe(0)
  })

  it('目標日が過去（学習日ゼロ）ならUNAVAILABLEを返す', () => {
    expect(requiredPerDay(10, '2026-07-10', '2026-07-01', 7)).toBe(REQUIRED_PER_DAY_UNAVAILABLE)
    expect(requiredPerDay(10, '2026-07-10', '2026-07-10', 7)).toBe(REQUIRED_PER_DAY_UNAVAILABLE)
  })
})

describe('projectedCompletionDate', () => {
  it('perDayを積み上げてremainingを消化しきる学習日を返す', () => {
    expect(projectedCompletionDate(90, 10, '2026-07-01', 7)).toBe('2026-07-09')
  })

  it('requiredPerDayとの往復整合性（完了予測日が目標日以前になる）', () => {
    const goalDate = '2026-07-10'
    const perDay = requiredPerDay(90, '2026-07-01', goalDate, 7)
    const completion = projectedCompletionDate(90, perDay, '2026-07-01', 7)
    expect(completion <= goalDate).toBe(true)
  })

  it('perDayが0以下ならfromDateを返す（0除算ガード）', () => {
    expect(projectedCompletionDate(10, 0, '2026-07-01', 7)).toBe('2026-07-01')
    expect(projectedCompletionDate(10, -1, '2026-07-01', 7)).toBe('2026-07-01')
  })

  it('remainingが0以下ならfromDateを返す', () => {
    expect(projectedCompletionDate(0, 10, '2026-07-01', 7)).toBe('2026-07-01')
  })
})

describe('dailyMinutes', () => {
  it('1日あたり問題数 × 1問あたり分数を返す', () => {
    expect(dailyMinutes(10, 1.5)).toBe(15)
  })

  it('perDayが0なら0を返す', () => {
    expect(dailyMinutes(0, 1.5)).toBe(0)
  })
})
