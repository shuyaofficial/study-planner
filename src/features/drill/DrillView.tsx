import { useEffect, useRef, useState } from 'react'
import type { DrillBatch, DrillCourse, DrillProblem } from '../../lib/types'
import { getProblemsByCourse, listBatchesByCourse, listDrillCourses, saveBatchWithProblems } from '../../lib/db'
import CourseSetup from './CourseSetup'
import GoalSection from './GoalSection'
import DrillDashboard from './DrillDashboard'
import BatchRunner from './BatchRunner'
import { buildFreshBatch } from './batchFactory'
import { measurePace } from './paceSchedule'
import './drill.css'

type ViewState = 'loading' | 'setup' | 'dashboard' | 'running' | 'result' | 'course-complete'

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function DrillView() {
  const [courses, setCourses] = useState<DrillCourse[]>([])
  const [courseId, setCourseId] = useState('')
  const [batches, setBatches] = useState<DrillBatch[]>([])
  const [problems, setProblems] = useState<DrillProblem[]>([])
  const [state, setState] = useState<ViewState>('loading')
  const [activeBatch, setActiveBatch] = useState<DrillBatch | null>(null)
  const [lastResult, setLastResult] = useState<{ batch: DrillBatch; problems: DrillProblem[] } | null>(null)
  const [showSetup, setShowSetup] = useState(false)
  const refreshSeq = useRef(0)

  useEffect(() => {
    void loadCourses()
  }, [])

  useEffect(() => {
    if (!courseId) return
    void loadCourseData(courseId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId])

  async function loadCourses() {
    const list = await listDrillCourses()
    setCourses(list)
    if (list.length === 0) {
      setState('setup')
      return
    }
    setCourseId((current) => (current && list.some((c) => c.id === current) ? current : list[0].id))
  }

  async function loadCourseData(id: string) {
    const seq = ++refreshSeq.current
    const [batchList, problemList] = await Promise.all([listBatchesByCourse(id), getProblemsByCourse(id)])
    if (seq !== refreshSeq.current) return
    setBatches(batchList)
    setProblems(problemList)

    const last = batchList[batchList.length - 1]
    if (last && last.status !== 'done') {
      setActiveBatch(last)
      setState('running')
    } else {
      setState('dashboard')
    }
  }

  function handleCourseSaved(course: DrillCourse) {
    setShowSetup(false)
    setCourseId(course.id)
    void loadCourses()
  }

  const course = courses.find((c) => c.id === courseId)

  async function startNextBatch() {
    if (!course) return
    const cumulativeDone = batches.filter((b) => b.status === 'done').length * course.batchSize
    const nextRound = Math.floor(cumulativeDone / course.totalProblems) + 1
    if (nextRound > course.rounds) {
      setState('course-complete')
      return
    }
    const { batch, problems: freshProblems } = buildFreshBatch(course, batches)
    await saveBatchWithProblems(batch, freshProblems)
    setBatches((prev) => [...prev, batch])
    setActiveBatch(batch)
    setLastResult(null)
    setState('running')
  }

  function handleBatchChange(updated: DrillBatch) {
    setActiveBatch(updated)
    setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
  }

  function handleBatchFinished(finished: DrillBatch, finishedProblems: DrillProblem[]) {
    setProblems((prev) => {
      const otherProblems = prev.filter((p) => p.batchId !== finished.id)
      return [...otherProblems, ...finishedProblems]
    })
    setLastResult({ batch: finished, problems: finishedProblems })
    setActiveBatch(null)
    setState('result')
  }

  if (state === 'loading') {
    return (
      <div className="section">
        <p className="note">読み込み中…</p>
      </div>
    )
  }

  if (state === 'setup' || showSetup) {
    return (
      <CourseSetup
        onSaved={handleCourseSaved}
        onCancel={courses.length > 0 ? () => setShowSetup(false) : undefined}
      />
    )
  }

  if (!course) {
    return (
      <div className="empty-state section">
        <p>演習コースがまだありません。</p>
        <button type="button" className="btn" onClick={() => setShowSetup(true)}>
          コースを作る
        </button>
      </div>
    )
  }

  const courseSelector = courses.length > 1 && (
    <div className="drill-course-bar">
      <label className="note">
        コース:{' '}
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn btn-ghost" onClick={() => setShowSetup(true)}>
        新しいコースを作る
      </button>
    </div>
  )

  if (state === 'running' && activeBatch) {
    return (
      <div>
        {courseSelector}
        <BatchRunner
          course={course}
          batch={activeBatch}
          onBatchChange={handleBatchChange}
          onFinished={handleBatchFinished}
        />
      </div>
    )
  }

  if (state === 'result' && lastResult) {
    const correctCount = lastResult.problems.filter((p) => p.correct === true).length
    const rate = lastResult.problems.length > 0 ? correctCount / lastResult.problems.length : 0
    const celebrate = rate >= 0.8
    const minutesPerProblem = lastResult.batch.elapsedMs / lastResult.problems.length / 60000

    return (
      <div>
        {courseSelector}
        <section className="section">
          <h2>お疲れさまでした</h2>
          <div className={`card drill-result-card ${celebrate ? 'drill-celebrate' : ''}`}>
            {celebrate && <p style={{ fontSize: '1.5rem', margin: 0 }}>よくできました</p>}
            <p className="drill-result-score">
              {correctCount} / {lastResult.problems.length}
            </p>
            <p className="drill-result-meta">
              経過時間 {formatElapsed(lastResult.batch.elapsedMs)} ・ {minutesPerProblem.toFixed(1)}分/問
            </p>
            <button type="button" className="btn" onClick={() => void startNextBatch()}>
              次の10問へ
            </button>
          </div>
        </section>
      </div>
    )
  }

  if (state === 'course-complete') {
    return (
      <div>
        {courseSelector}
        <div className="empty-state section">
          <p>「{course.name}」の全周回が完了しました。おつかれさまでした。</p>
          <button type="button" className="btn" onClick={() => setState('dashboard')}>
            ダッシュボードに戻る
          </button>
        </div>
      </div>
    )
  }

  const hasFinishedBatch = batches.some((b) => b.status === 'done')
  const suggestedMinutesPerProblem = measurePace(batches, course.batchSize)

  return (
    <div>
      {courseSelector}
      {hasFinishedBatch ? (
        <DrillDashboard
          course={course}
          batches={batches}
          problems={problems}
          onStartNextBatch={() => void startNextBatch()}
        />
      ) : (
        <div className="empty-state section">
          <p>「{course.name}」の演習をまだ始めていません。最初の10問から始めましょう。</p>
          <button type="button" className="btn" onClick={() => void startNextBatch()}>
            次の10問を始める
          </button>
        </div>
      )}
      <GoalSection
        course={course}
        problems={problems}
        suggestedMinutesPerProblem={suggestedMinutesPerProblem}
        onSaved={(saved) => setCourses((prev) => prev.map((c) => (c.id === saved.id ? saved : c)))}
      />
    </div>
  )
}
