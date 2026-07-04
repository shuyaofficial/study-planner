import { useEffect, useMemo, useRef, useState } from 'react'
import type { Material, Plan, PlanItem } from '../../lib/types'
import { deletePlan, listMaterials, listPlans, newId, savePlan } from '../../lib/db'
import { getActiveMaterialId, setActiveMaterialId } from '../../lib/settings'
import { generateSchedule, progressOf, reschedule, todayStr } from './schedule'

function ProgressRing({ ratio, label }: { ratio: number; label: string }) {
  const radius = 26
  const circumference = 2 * Math.PI * radius
  const percent = Math.round(ratio * 100)
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${label} ${percent}%`}>
      <circle cx="38" cy="38" r={radius} fill="none" stroke="var(--rule)" strokeWidth="6" />
      <circle
        cx="38"
        cy="38"
        r={radius}
        fill="none"
        stroke="var(--indigo)"
        strokeWidth="6"
        strokeDasharray={`${circumference * ratio} ${circumference}`}
        strokeLinecap="round"
        transform="rotate(-90 38 38)"
      />
      <text x="38" y="36" textAnchor="middle" fontSize="14" fontWeight="600" fill="var(--ink)">
        {percent}%
      </text>
      <text x="38" y="50" textAnchor="middle" fontSize="9" fill="var(--ink-soft)">
        {label}
      </text>
    </svg>
  )
}

interface PlanFormValues {
  startDate: string
  totalDays: number
  rounds: number
  minutesPerDay: number
  studyDaysPerWeek: number
}

const DEFAULT_FORM: PlanFormValues = {
  startDate: todayStr(),
  totalDays: 30,
  rounds: 3,
  minutesPerDay: 120,
  studyDaysPerWeek: 7,
}

export default function PlannerView() {
  const [materials, setMaterials] = useState<Material[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [materialId, setMaterialId] = useState(() => getActiveMaterialId())
  const [form, setForm] = useState<PlanFormValues>(DEFAULT_FORM)
  const [showForm, setShowForm] = useState(false)
  const [error, setError] = useState('')
  const refreshSeq = useRef(0)

  useEffect(() => {
    void refresh()
  }, [])

  async function refresh() {
    const seq = ++refreshSeq.current
    const [ms, ps] = await Promise.all([listMaterials(), listPlans()])
    if (seq !== refreshSeq.current) return // 古い読み込みが新しい状態を上書きしない
    setMaterials(ms)
    setPlans(ps)
    setMaterialId((current) => {
      if (current && ms.some((m) => m.id === current)) return current
      return ms[0]?.id ?? ''
    })
  }

  const material = materials.find((m) => m.id === materialId)
  const plan = plans.find((p) => p.materialId === materialId)
  const today = todayStr()

  const todayItems = useMemo(() => plan?.items.filter((i) => i.date === today) ?? [], [plan, today])
  const nextPending = plan?.items.find((i) => !i.done)
  const overdueCount = plan?.items.filter((i) => !i.done && i.date < today).length ?? 0

  function handleSelectMaterial(id: string) {
    setMaterialId(id)
    setActiveMaterialId(id)
    setShowForm(false)
    setError('')
  }

  async function handleGenerate() {
    if (!material) return
    setError('')
    try {
      const items = generateSchedule({
        pageCount: material.pageCount,
        chapters: material.chapters,
        startDate: form.startDate,
        totalDays: form.totalDays,
        rounds: form.rounds,
        minutesPerDay: form.minutesPerDay,
        studyDaysPerWeek: form.studyDaysPerWeek,
      })
      if (plan) await deletePlan(plan.id)
      await savePlan({
        id: newId(),
        materialId: material.id,
        startDate: form.startDate,
        totalDays: form.totalDays,
        rounds: form.rounds,
        minutesPerDay: form.minutesPerDay,
        studyDaysPerWeek: form.studyDaysPerWeek,
        items,
        createdAt: Date.now(),
      })
      setShowForm(false)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : '計画の生成に失敗しました。')
    }
  }

  async function toggleDone(itemId: string) {
    if (!plan) return
    const items = plan.items.map((item) => (item.id === itemId ? { ...item, done: !item.done } : item))
    await savePlan({ ...plan, items })
    await refresh()
  }

  async function handleReschedule() {
    if (!plan) return
    const items = reschedule(plan.items, today, plan.studyDaysPerWeek)
    await savePlan({ ...plan, items })
    await refresh()
  }

  if (materials.length === 0) {
    return (
      <div className="empty-state section">
        <p>教材がまだありません。まず教材タブからPDFを追加してください。</p>
        <a className="btn" href="#materials">
          教材を追加する
        </a>
      </div>
    )
  }

  const roundProgress = plan
    ? Array.from({ length: plan.rounds }, (_, k) =>
        progressOf(plan.items.filter((i) => i.round === k + 1)),
      )
    : []

  return (
    <div>
      <section className="section">
        <h2>今日の学習</h2>
        <div style={{ marginBottom: 'var(--space-2)' }}>
          <label className="note">
            教材:{' '}
            <select value={materialId} onChange={(e) => handleSelectMaterial(e.target.value)}>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {plan ? (
          <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px' }}>
              {todayItems.length > 0 ? (
                todayItems.map((item) => (
                  <p key={item.id} style={{ margin: '0 0 0.3em' }}>
                    <strong style={{ fontFamily: 'var(--font-serif)', fontSize: 'var(--text-lg)' }}>
                      {item.round}周目 p.{item.startPage}–{item.endPage}
                    </strong>
                    <span className="note" style={{ marginLeft: '0.8em' }}>
                      目安 {item.minutes}分
                    </span>
                    {item.chapterTitles.length > 0 && (
                      <span className="note" style={{ display: 'block' }}>{item.chapterTitles.join(' / ')}</span>
                    )}
                  </p>
                ))
              ) : nextPending ? (
                <p style={{ margin: 0 }}>
                  今日の予定はありません。次の学習: {nextPending.date}（{nextPending.round}周目 p.
                  {nextPending.startPage}–{nextPending.endPage}）
                </p>
              ) : (
                <p style={{ margin: 0 }}>🎉 全範囲を完了しました。おつかれさまでした。</p>
              )}
              <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-2)', flexWrap: 'wrap' }}>
                <a className="btn" href="#chat">
                  今日の範囲をチャットで学ぶ
                </a>
                {overdueCount > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={() => void handleReschedule()}>
                    遅れ{overdueCount}回分をリスケ
                  </button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
              {roundProgress.map((p, k) => (
                <ProgressRing key={k} ratio={p.ratio} label={`${k + 1}周目`} />
              ))}
            </div>
          </div>
        ) : (
          <div className="card">
            <p style={{ marginTop: 0 }}>「{material?.name}」の計画はまだありません。</p>
            <button type="button" className="btn" onClick={() => setShowForm(true)}>
              計画を作る
            </button>
          </div>
        )}
      </section>

      {(showForm || !plan) && showForm && material && (
        <section className="section">
          <h2>計画の条件</h2>
          <div className="card">
            <div className="form-grid">
              <label>
                開始日
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </label>
              <label>
                目標期間（日）
                <input
                  type="number"
                  min={1}
                  value={form.totalDays}
                  onChange={(e) => setForm({ ...form, totalDays: Number(e.target.value) })}
                />
              </label>
              <label>
                周回数
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={form.rounds}
                  onChange={(e) => setForm({ ...form, rounds: Number(e.target.value) })}
                />
              </label>
              <label>
                1日の学習時間（分）
                <input
                  type="number"
                  min={10}
                  step={10}
                  value={form.minutesPerDay}
                  onChange={(e) => setForm({ ...form, minutesPerDay: Number(e.target.value) })}
                />
              </label>
              <label>
                週の学習日数
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={form.studyDaysPerWeek}
                  onChange={(e) => setForm({ ...form, studyDaysPerWeek: Number(e.target.value) })}
                />
              </label>
            </div>
            <p className="note">
              周回には重み付けがあります（例: 3周なら 1周目57% / 2周目29% / 3周目14%
              の時間配分）。章の切れ目が近い場合は日々の区切りを章末に合わせます。
            </p>
            {error && <p className="error-note">{error}</p>}
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <button type="button" className="btn" onClick={() => void handleGenerate()}>
                {plan ? '計画を作り直す（既存は破棄）' : 'この条件で計画を生成'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>
                閉じる
              </button>
            </div>
          </div>
        </section>
      )}

      {plan && (
        <section className="section">
          <h2>スケジュール</h2>
          <div style={{ marginBottom: 'var(--space-2)', display: 'flex', gap: 'var(--space-2)' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setShowForm(true)}>
              条件を変えて作り直す
            </button>
          </div>
          <table className="ruled-table">
            <thead>
              <tr>
                <th>済</th>
                <th>日付</th>
                <th>周回</th>
                <th>範囲</th>
                <th>章</th>
                <th>目安</th>
              </tr>
            </thead>
            <tbody>
              {plan.items.map((item: PlanItem) => (
                <tr
                  key={item.id}
                  className={[item.done ? 'done' : '', item.date === today ? 'today-row' : '']
                    .filter(Boolean)
                    .join(' ')}
                >
                  <td>
                    <input
                      type="checkbox"
                      className="check"
                      checked={item.done}
                      aria-label={`${item.date} ${item.round}周目を完了にする`}
                      onChange={() => void toggleDone(item.id)}
                    />
                  </td>
                  <td>{item.date.slice(5).replace('-', '/')}</td>
                  <td>{item.round}周目</td>
                  <td className="range-text">
                    p.{item.startPage}–{item.endPage}
                  </td>
                  <td className="note">{item.chapterTitles.join(' / ')}</td>
                  <td>{item.minutes}分</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}
