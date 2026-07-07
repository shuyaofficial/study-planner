import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { DrillBatch, DrillCourse, DrillProblem } from '../../lib/types'
import { correctRate, paceTrend, perBatchRate, streak, totalDrilled } from './stats'
import { todayStr } from '../planner/schedule'

type Props = {
  course: DrillCourse
  batches: DrillBatch[]
  problems: DrillProblem[]
  onStartNextBatch: () => void
}

function CorrectRateRing({ ratio }: { ratio: number }) {
  const radius = 30
  const circumference = 2 * Math.PI * radius
  const percent = Math.round(ratio * 100)
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={`正答率 ${percent}%`}>
      <circle cx="42" cy="42" r={radius} fill="none" stroke="var(--rule)" strokeWidth="7" />
      <circle
        cx="42"
        cy="42"
        r={radius}
        fill="none"
        stroke="var(--accent-cyan)"
        strokeWidth="7"
        strokeDasharray={`${circumference * ratio} ${circumference}`}
        strokeLinecap="round"
        transform="rotate(-90 42 42)"
      />
      <text x="42" y="40" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)">
        {percent}%
      </text>
      <text x="42" y="55" textAnchor="middle" fontSize="9" fill="var(--ink-soft)">
        正答率
      </text>
    </svg>
  )
}

function PaceSparkline({ values }: { values: number[] }) {
  if (values.length === 0) return <p className="note">まだデータがありません。</p>
  const max = Math.max(...values, 0.1)
  return (
    <div className="drill-sparkline" aria-label="分/問トレンド">
      {values.slice(-12).map((v, i) => (
        <div
          key={i}
          className="drill-sparkline-bar"
          style={{ height: `${Math.max(8, (v / max) * 100)}%` }}
          title={`${v.toFixed(1)}分/問`}
        />
      ))}
    </div>
  )
}

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null
  const today = todayStr()
  const [ty, tm, td] = today.split('-').map(Number)
  const [gy, gm, gd] = dateStr.split('-').map(Number)
  const t = new Date(ty, tm - 1, td)
  const g = new Date(gy, gm - 1, gd)
  return Math.round((g.getTime() - t.getTime()) / (24 * 60 * 60 * 1000))
}

export default function DrillDashboard({ course, batches, problems, onStartNextBatch }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const rate = correctRate(problems)
  const drilled = totalDrilled(problems)
  const pace = paceTrend(batches, course.batchSize)
  const currentStreak = streak(batches)
  const remainingDays = daysUntil(course.goalDate)
  const weakProblems = problems.filter((p) => p.correct === false)
  const batchRates = perBatchRate(batches, problems)
  const lastBatchRate = batchRates[batchRates.length - 1]
  const celebrate = lastBatchRate !== undefined && lastBatchRate >= 0.8

  return (
    <section className="section">
      <h2>ダッシュボード</h2>
      <div className={`card drill-dashboard ${celebrate ? 'drill-celebrate' : ''}`}>
        <div className="drill-dashboard-stats">
          <CorrectRateRing ratio={rate} />
          <div className="drill-stat">
            <span className="drill-stat-value">{drilled}</span>
            <span className="drill-stat-label">累計採点数</span>
          </div>
          <div className="drill-stat">
            <span className="drill-stat-value">
              {currentStreak}
              <span className="drill-stat-unit">日</span>
            </span>
            <span className="drill-stat-label">連続学習</span>
          </div>
          <div className="drill-stat">
            <span className="drill-stat-value">
              {remainingDays !== null ? remainingDays : '—'}
              {remainingDays !== null && <span className="drill-stat-unit">日</span>}
            </span>
            <span className="drill-stat-label">目標まで</span>
          </div>
        </div>

        <div className="drill-pace-trend">
          <p className="note" style={{ margin: '0 0 0.4em' }}>
            分/問トレンド
          </p>
          <PaceSparkline values={pace} />
        </div>

        <button type="button" className="btn" onClick={onStartNextBatch}>
          次の10問を始める
        </button>
      </div>

      {weakProblems.length > 0 && (
        <div className="card" style={{ marginTop: 'var(--space-3)' }}>
          <h3 style={{ marginBottom: 'var(--space-2)' }}>苦手復習（×の問題）</h3>
          <ul className="drill-weak-list">
            {weakProblems.map((p) => (
              <li key={p.id} className="drill-weak-item">
                <button
                  type="button"
                  className="drill-weak-toggle"
                  onClick={() => setExpandedId(expandedId === p.id ? null : p.id)}
                  aria-expanded={expandedId === p.id}
                >
                  {p.problemText.slice(0, 60) || '（問題文なし）'}
                </button>
                {expandedId === p.id && (
                  <div className="drill-weak-explanation">
                    <ReactMarkdown>{p.aiExplanation || '（解説なし）'}</ReactMarkdown>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
