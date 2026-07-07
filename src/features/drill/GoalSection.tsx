import { useState } from 'react'
import type { DrillCourse, DrillProblem } from '../../lib/types'
import { saveDrillCourse } from '../../lib/db'
import { totalDrilled } from './stats'
import {
  REQUIRED_PER_DAY_UNAVAILABLE,
  dailyMinutes,
  projectedCompletionDate,
  requiredPerDay,
} from './paceSchedule'
import { todayStr } from '../planner/schedule'

type Props = {
  course: DrillCourse
  problems: DrillProblem[]
  suggestedMinutesPerProblem: number | null
  onSaved: (course: DrillCourse) => void
}

export default function GoalSection({ course, problems, suggestedMinutesPerProblem, onSaved }: Props) {
  const [goalDate, setGoalDate] = useState(course.goalDate ?? '')
  const [studyDaysPerWeek, setStudyDaysPerWeek] = useState(course.studyDaysPerWeek)
  const [minutesPerProblem, setMinutesPerProblem] = useState<string>(
    course.minutesPerProblem !== null
      ? String(course.minutesPerProblem)
      : suggestedMinutesPerProblem !== null
        ? suggestedMinutesPerProblem.toFixed(1)
        : '',
  )

  const remaining = Math.max(0, course.totalProblems * course.rounds - totalDrilled(problems))
  const today = todayStr()
  const perDay = goalDate ? requiredPerDay(remaining, today, goalDate, studyDaysPerWeek) : REQUIRED_PER_DAY_UNAVAILABLE
  const isUnavailable = perDay === REQUIRED_PER_DAY_UNAVAILABLE

  async function handleSave() {
    const parsedMinutes = Number(minutesPerProblem)
    const saved: DrillCourse = {
      ...course,
      goalDate: goalDate || null,
      studyDaysPerWeek,
      minutesPerProblem: minutesPerProblem && !Number.isNaN(parsedMinutes) ? parsedMinutes : null,
      updatedAt: Date.now(),
    }
    await saveDrillCourse(saved)
    onSaved(saved)
  }

  return (
    <section className="section">
      <h2>逆算目標設定</h2>
      <div className="card">
        <div className="form-grid">
          <label>
            目標完了日
            <input type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} />
          </label>
          <label>
            週の学習日数
            <input
              type="number"
              min={1}
              max={7}
              value={studyDaysPerWeek}
              onChange={(e) => setStudyDaysPerWeek(Number(e.target.value))}
            />
          </label>
          <label>
            1問あたりの分数
            <input
              type="number"
              min={0}
              step={0.1}
              value={minutesPerProblem}
              onChange={(e) => setMinutesPerProblem(e.target.value)}
              placeholder={suggestedMinutesPerProblem !== null ? suggestedMinutesPerProblem.toFixed(1) : undefined}
            />
          </label>
        </div>

        <div className="drill-goal-result">
          {!goalDate || isUnavailable ? (
            <p className="note">目標日を先に設定してください。</p>
          ) : (
            <p>
              残り <strong>{remaining}</strong> 問 ・ 1日あたり <strong>{perDay}</strong> 問必要です。
              {minutesPerProblem && !Number.isNaN(Number(minutesPerProblem)) && (
                <>
                  {' '}
                  （目安 {Math.round(dailyMinutes(perDay, Number(minutesPerProblem)))}分/日）
                </>
              )}
              <br />
              このペースなら <strong>{projectedCompletionDate(remaining, perDay, today, studyDaysPerWeek)}</strong>{' '}
              に完了見込みです。
            </p>
          )}
        </div>

        <button type="button" className="btn" onClick={() => void handleSave()}>
          保存
        </button>
      </div>
    </section>
  )
}
