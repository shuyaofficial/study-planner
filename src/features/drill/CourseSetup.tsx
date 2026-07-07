import { useState } from 'react'
import type { DrillCourse } from '../../lib/types'
import { newId, saveDrillCourse } from '../../lib/db'

type Props = {
  course?: DrillCourse
  onSaved: (course: DrillCourse) => void
  onCancel?: () => void
}

interface FormValues {
  name: string
  totalProblems: string
  rounds: string
  batchSize: string
}

function formFromCourse(course?: DrillCourse): FormValues {
  if (!course) {
    return { name: '', totalProblems: '', rounds: '1', batchSize: '10' }
  }
  return {
    name: course.name,
    totalProblems: String(course.totalProblems),
    rounds: String(course.rounds),
    batchSize: String(course.batchSize),
  }
}

function isPositiveInteger(value: string): boolean {
  if (!/^\d+$/.test(value.trim())) return false
  return Number(value) > 0
}

export default function CourseSetup({ course, onSaved, onCancel }: Props) {
  const [form, setForm] = useState<FormValues>(() => formFromCourse(course))
  const [error, setError] = useState('')

  async function handleSubmit() {
    setError('')
    if (!form.name.trim()) {
      setError('コース名を入力してください。')
      return
    }
    if (!isPositiveInteger(form.totalProblems)) {
      setError('総問題数は1以上の整数で入力してください。')
      return
    }
    if (!isPositiveInteger(form.rounds)) {
      setError('周回数は1以上の整数で入力してください。')
      return
    }
    if (!isPositiveInteger(form.batchSize)) {
      setError('バッチサイズは1以上の整数で入力してください。')
      return
    }

    const now = Date.now()
    const saved: DrillCourse = course
      ? {
          ...course,
          name: form.name.trim(),
          totalProblems: Number(form.totalProblems),
          rounds: Number(form.rounds),
          batchSize: Number(form.batchSize),
          updatedAt: now,
        }
      : {
          id: newId(),
          name: form.name.trim(),
          totalProblems: Number(form.totalProblems),
          rounds: Number(form.rounds),
          batchSize: Number(form.batchSize),
          createdAt: now,
          updatedAt: now,
          goalDate: null,
          studyDaysPerWeek: 7,
          minutesPerProblem: null,
        }

    await saveDrillCourse(saved)
    onSaved(saved)
  }

  return (
    <section className="section">
      <h2>{course ? 'コースを編集' : '演習コースを作る'}</h2>
      <div className="card">
        <div className="form-grid">
          <label>
            コース名
            <input
              type="text"
              value={form.name}
              placeholder="例: 基本情報 午前"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            総問題数
            <input
              type="number"
              min={1}
              value={form.totalProblems}
              onChange={(e) => setForm({ ...form, totalProblems: e.target.value })}
            />
          </label>
          <label>
            周回数
            <input
              type="number"
              min={1}
              value={form.rounds}
              onChange={(e) => setForm({ ...form, rounds: e.target.value })}
            />
          </label>
          <label>
            1バッチの問題数
            <input
              type="number"
              min={1}
              value={form.batchSize}
              onChange={(e) => setForm({ ...form, batchSize: e.target.value })}
            />
          </label>
        </div>
        {error && <p className="error-note">{error}</p>}
        <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
          <button type="button" className="btn" onClick={() => void handleSubmit()}>
            {course ? '保存' : 'コースを作成'}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              閉じる
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
