/**
 * 新規バッチ・問題の組み立てロジック（純粋関数）。
 * BatchRunner.tsx から分離し、react/only-export-components 警告を避ける
 * （コンポーネントファイルは Fast Refresh のためコンポーネントのみをexportする）。
 */
import type { DrillBatch, DrillCourse, DrillProblem } from '../../lib/types'
import { newId } from '../../lib/db'

export function buildFreshBatch(
  course: DrillCourse,
  priorBatches: DrillBatch[],
): { batch: DrillBatch; problems: DrillProblem[] } {
  const doneBatches = priorBatches.filter((b) => b.status === 'done')
  const completedInRounds = doneBatches.length * course.batchSize
  const round = Math.floor(completedInRounds / course.totalProblems) + 1
  const batchNumber = priorBatches.length + 1
  const startProblemIndex = (completedInRounds % course.totalProblems) + 1

  const batchId = newId()
  const batch: DrillBatch = {
    id: batchId,
    courseId: course.id,
    round,
    batchNumber,
    startProblemIndex,
    startedAt: Date.now(),
    finishedAt: null,
    elapsedMs: 0,
    status: 'input',
  }
  const problems: DrillProblem[] = Array.from({ length: course.batchSize }, (_, i) => ({
    id: newId(),
    batchId,
    courseId: course.id,
    indexInBatch: i,
    problemText: '',
    aiExplanation: '',
    understood: false,
    correct: null,
    answeredAt: null,
  }))
  return { batch, problems }
}
