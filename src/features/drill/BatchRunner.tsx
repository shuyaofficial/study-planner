import { useEffect, useMemo, useState } from 'react'
import type { DrillBatch, DrillCourse, DrillProblem } from '../../lib/types'
import { getProblemsByBatch, saveDrillBatch } from '../../lib/db'
import { useDrillTimer } from './useDrillTimer'
import BatchInputPhase from './BatchInputPhase'
import BatchTestPhase from './BatchTestPhase'

type Props = {
  course: DrillCourse
  batch: DrillBatch
  onBatchChange: (batch: DrillBatch) => void
  onFinished: (batch: DrillBatch, problems: DrillProblem[]) => void
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function BatchRunner({ course, batch, onBatchChange, onFinished }: Props) {
  const [problems, setProblems] = useState<DrillProblem[]>([])
  const [isLoaded, setIsLoaded] = useState(false)
  const timer = useDrillTimer()

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const loaded = await getProblemsByBatch(batch.id)
      if (cancelled) return
      setProblems(loaded)
      setIsLoaded(true)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch.id])

  useEffect(() => {
    if (batch.status !== 'done') {
      timer.start()
    }
    return () => timer.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch.id])

  const gradedCount = useMemo(() => problems.filter((p) => p.correct !== null).length, [problems])
  const allGraded = problems.length > 0 && gradedCount === problems.length

  async function handleFinishInput() {
    const updated: DrillBatch = { ...batch, status: 'testing' }
    await saveDrillBatch(updated)
    onBatchChange(updated)
  }

  async function handleProblemsChange(next: DrillProblem[]) {
    setProblems(next)
    if (batch.status === 'testing' && next.length > 0 && next.every((p) => p.correct !== null)) {
      timer.stop()
      const finishedAt = Date.now()
      const finished: DrillBatch = {
        ...batch,
        finishedAt,
        elapsedMs: finishedAt - batch.startedAt,
        status: 'done',
      }
      await saveDrillBatch(finished)
      onBatchChange(finished)
      onFinished(finished, next)
    }
  }

  if (!isLoaded) {
    return (
      <section className="section">
        <div className="card">
          <p className="note">読み込み中…</p>
        </div>
      </section>
    )
  }

  return (
    <section className="section">
      <div className="drill-runner-header">
        <h2>
          {course.name} — {batch.round}周目 バッチ{batch.batchNumber}
        </h2>
        <span className="drill-timer" aria-live="polite">
          {formatElapsed(timer.elapsedMs)}
        </span>
      </div>

      {batch.status === 'input' && (
        <BatchInputPhase
          problems={problems}
          onProblemsChange={(next) => setProblems(next)}
          onFinishInput={() => void handleFinishInput()}
        />
      )}

      {batch.status === 'testing' && !allGraded && (
        <BatchTestPhase problems={problems} onProblemsChange={(next) => void handleProblemsChange(next)} />
      )}
    </section>
  )
}
