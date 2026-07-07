/**
 * 演習（10問高速回転ループ勉強法）の逆算スケジューラ。
 * 実測ペースから「1日何問やれば目標日に間に合うか」を逆算する純粋関数群。
 * 日付計算・学習日列挙は planner/schedule.ts の既存ヘルパーを再利用する。
 */
import type { DrillBatch } from '../../lib/types'
import { studyDates } from '../planner/schedule'

// 1問あたりこの分数を超えるバッチは「離席・中断」による外れ値とみなして除外する
const OUTLIER_MINUTES_PER_PROBLEM = 30
const MS_PER_MINUTE = 60_000

// 学習日が0件、または目標日が過去などで逆算不能な場合の番兵値。
// UI側はこの値を見て「目標日を先に設定してください」を表示する。
export const REQUIRED_PER_DAY_UNAVAILABLE = Infinity

function isValidBatch(batch: DrillBatch, batchSize: number): boolean {
  if (batch.status !== 'done') return false
  if (batch.elapsedMs <= 0) return false
  const minutesPerProblem = batch.elapsedMs / batchSize / MS_PER_MINUTE
  return minutesPerProblem <= OUTLIER_MINUTES_PER_PROBLEM
}

/**
 * バッチの実測時間から平均ペース（分/問）を算出する。
 * 中断・離席などで異常に時間がかかったバッチ（1問あたり30分超）や
 * 未完了（status !== 'done'）・elapsedMsが0以下のバッチは外れ値として除外する。
 * 有効なサンプルが1件も無ければ null を返す。
 *
 * 注: DrillBatch には問題数フィールドが無いため、コース設定の batchSize を
 * 呼び出し側から渡してもらう想定（1バッチ=batchSize問として計算する）。
 */
export function measurePace(batches: DrillBatch[], batchSize: number): number | null {
  const validBatches = batches.filter((batch) => isValidBatch(batch, batchSize))
  if (validBatches.length === 0) return null

  const totalElapsedMs = validBatches.reduce((sum, batch) => sum + batch.elapsedMs, 0)
  const totalProblems = validBatches.length * batchSize
  return totalElapsedMs / totalProblems / MS_PER_MINUTE
}

/**
 * 残り問題数を、fromDate〜goalDate間の学習日数で割って「1日あたり必要な問題数」を返す。
 * 学習日が0件（=期間が短すぎる、または goalDate が fromDate 以前）の場合は
 * REQUIRED_PER_DAY_UNAVAILABLE（Infinity）を返す。
 * remaining が 0 以下ならまだ完了しているので 0 を返す。
 */
export function requiredPerDay(
  remaining: number,
  fromDate: string,
  goalDate: string,
  daysPerWeek: number,
): number {
  if (remaining <= 0) return 0

  const totalCalendarDays = daysBetween(fromDate, goalDate)
  if (totalCalendarDays <= 0) return REQUIRED_PER_DAY_UNAVAILABLE

  const dates = studyDates(fromDate, totalCalendarDays, daysPerWeek)
  if (dates.length === 0) return REQUIRED_PER_DAY_UNAVAILABLE

  return Math.ceil(remaining / dates.length)
}

function daysBetween(fromDate: string, goalDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number)
  const [gy, gm, gd] = goalDate.split('-').map(Number)
  const from = new Date(fy, fm - 1, fd)
  const goal = new Date(gy, gm - 1, gd)
  const msPerDay = 24 * 60 * 60 * 1000
  return Math.round((goal.getTime() - from.getTime()) / msPerDay)
}

/**
 * 1日あたりの消化数（perDay）を学習日ごとに積み上げ、remaining問を消化しきる
 * 最後の学習日の日付（YYYY-MM-DD）を返す。
 * perDay が 0 以下の場合は計算不能として fromDate をそのまま返す。
 */
export function projectedCompletionDate(
  remaining: number,
  perDay: number,
  fromDate: string,
  daysPerWeek: number,
): string {
  if (remaining <= 0) return fromDate
  if (perDay <= 0) return fromDate

  const neededStudyDays = Math.ceil(remaining / perDay)
  // 必要な学習日数ぶんを確実に含むカレンダー日数を見積もる（間引き率の逆数＋余裕）
  const neededCalendarDays = Math.ceil((neededStudyDays * 7) / daysPerWeek) + 7
  const dates = studyDates(fromDate, neededCalendarDays, daysPerWeek)

  const lastIndex = Math.min(neededStudyDays, dates.length) - 1
  if (lastIndex < 0) return fromDate
  return dates[lastIndex]
}

/** 1日あたりの学習分数 = 1日あたり問題数 × 1問あたり分数 */
export function dailyMinutes(perDay: number, minutesPerProblem: number): number {
  return perDay * minutesPerProblem
}
