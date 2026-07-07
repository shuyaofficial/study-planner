/**
 * 演習（10問高速回転ループ勉強法）のダッシュボード集計。
 * 1コース分の DrillBatch[] / DrillProblem[] を受け取り、進捗・正答率・
 * ペース推移・継続日数（ストリーク）を算出する純粋関数群。
 */
import type { DrillBatch, DrillProblem } from '../../lib/types'

const MS_PER_MINUTE = 60_000
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** 採点済み（正誤が記録された）問題数 */
export function totalDrilled(problems: DrillProblem[]): number {
  return problems.filter((p) => p.correct !== null).length
}

/** 正答率（○ / (○+×)）。null（未採点）は無視。採点済みが0件なら0を返す */
export function correctRate(problems: DrillProblem[]): number {
  const graded = problems.filter((p) => p.correct !== null)
  if (graded.length === 0) return 0
  const correctCount = graded.filter((p) => p.correct === true).length
  return correctCount / graded.length
}

/** 完了済みバッチごとの正答率を batchNumber 昇順で返す */
export function perBatchRate(batches: DrillBatch[], problems: DrillProblem[]): number[] {
  const finishedBatches = batches
    .filter((b) => b.status === 'done')
    .slice()
    .sort((a, b) => a.batchNumber - b.batchNumber)

  return finishedBatches.map((batch) => {
    const batchProblems = problems.filter((p) => p.batchId === batch.id)
    return correctRate(batchProblems)
  })
}

/**
 * 完了済みバッチごとの 分/問 推移を返す。
 * 順序: batchNumber 昇順（古い→新しい）。
 * elapsedMs / batchSize を分換算する（1バッチ=batchSize問という前提は
 * paceSchedule.measurePace と同じ）。
 */
export function paceTrend(batches: DrillBatch[], batchSize: number): number[] {
  return batches
    .filter((b) => b.status === 'done')
    .slice()
    .sort((a, b) => a.batchNumber - b.batchNumber)
    .map((batch) => batch.elapsedMs / batchSize / MS_PER_MINUTE)
}

function toLocalDayKey(timestampMs: number): string {
  const date = new Date(timestampMs)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 今日までの連続学習日数（ストリーク）を返す。
 * finishedAt をローカル日付にバケット化し、今日から遡って
 * 「その日に1件以上完了バッチがある」日が連続する数を数える。
 * 今日に実績が無ければ0を返す（前日で途切れた実績は数えない）。
 */
export function streak(batches: DrillBatch[]): number {
  const finishedDays = new Set(
    batches
      .filter((b) => b.status === 'done' && b.finishedAt !== null)
      .map((b) => toLocalDayKey(b.finishedAt as number)),
  )

  let count = 0
  let cursor = Date.now()
  while (finishedDays.has(toLocalDayKey(cursor))) {
    count += 1
    cursor -= MS_PER_DAY
  }
  return count
}
