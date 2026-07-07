import type { DrillProblem } from '../../lib/types'
import { saveDrillProblem } from '../../lib/db'

type Props = {
  problems: DrillProblem[]
  onProblemsChange: (problems: DrillProblem[]) => void
}

export default function BatchTestPhase({ problems, onProblemsChange }: Props) {
  const gradedCount = problems.filter((p) => p.correct !== null).length

  async function grade(problem: DrillProblem, correct: boolean) {
    const saved: DrillProblem = { ...problem, correct, answeredAt: Date.now() }
    await saveDrillProblem(saved)
    onProblemsChange(problems.map((p) => (p.id === saved.id ? saved : p)))
  }

  return (
    <div className="card drill-phase">
      <p className="note">
        テストフェーズ（採点済み {gradedCount} / {problems.length}）
      </p>
      <ol className="drill-test-list">
        {problems.map((p, i) => (
          <li key={p.id} className="drill-test-item">
            <p className="drill-test-text">
              {i + 1}. {p.problemText || '（問題文なし）'}
            </p>
            <div className="drill-test-buttons">
              <button
                type="button"
                className={`drill-grade-btn drill-grade-ok ${p.correct === true ? 'selected' : ''}`}
                onClick={() => void grade(p, true)}
                aria-pressed={p.correct === true}
              >
                ○
              </button>
              <button
                type="button"
                className={`drill-grade-btn drill-grade-ng ${p.correct === false ? 'selected' : ''}`}
                onClick={() => void grade(p, false)}
                aria-pressed={p.correct === false}
              >
                ×
              </button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
