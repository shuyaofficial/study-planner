import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { DrillProblem } from '../../lib/types'
import { saveDrillProblem } from '../../lib/db'
import { getApiKey, getConnectionMode, getModel, getTutorPersona } from '../../lib/settings'
import { DEFAULT_MODEL, runChat, toUserErrorMessage } from '../../lib/anthropic'
import { buildDrillPrompt } from './persona'

type Props = {
  problems: DrillProblem[]
  onProblemsChange: (problems: DrillProblem[]) => void
  onFinishInput: () => void
}

export default function BatchInputPhase({ problems, onProblemsChange, onFinishInput }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [streaming, setStreaming] = useState<string | null>(null)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  // アンマウント時に進行中のストリーミングを中断する（タブ離脱で通信が残らないように）。
  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const current = problems[currentIndex]
  const isLast = currentIndex === problems.length - 1
  const isBusy = streaming !== null

  function updateProblem(next: DrillProblem) {
    onProblemsChange(problems.map((p) => (p.id === next.id ? next : p)))
  }

  async function handleAskAi() {
    if (!current) return
    setError('')

    const mode = getConnectionMode()
    const apiKey = getApiKey()
    if (mode === 'api' && !apiKey) {
      setError('APIキーが未設定です。設定タブでAPIキーを登録するか、接続モードを「ローカルCLI」に切り替えてください。')
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    let acc = ''
    setStreaming('')

    try {
      const finalText = await runChat(mode, {
        apiKey,
        model: getModel() || DEFAULT_MODEL,
        materialContext: null,
        systemPrompt: getTutorPersona(),
        history: [{ role: 'user', content: buildDrillPrompt(current.problemText) }],
        signal: controller.signal,
        onDelta: (delta) => {
          acc += delta
          if (!controller.signal.aborted) setStreaming(acc)
        },
      })
      const saved: DrillProblem = { ...current, aiExplanation: finalText }
      await saveDrillProblem(saved)
      if (!controller.signal.aborted) {
        updateProblem(saved)
      }
    } catch (e) {
      if (acc) {
        const saved: DrillProblem = { ...current, aiExplanation: acc }
        await saveDrillProblem(saved)
        if (!controller.signal.aborted) updateProblem(saved)
      }
      if (!controller.signal.aborted) {
        setError(toUserErrorMessage(e))
      }
    } finally {
      abortRef.current = null
      setStreaming(null)
    }
  }

  async function handleToggleUnderstood() {
    if (!current) return
    const saved: DrillProblem = { ...current, understood: !current.understood }
    await saveDrillProblem(saved)
    updateProblem(saved)
  }

  function handleNext() {
    abortRef.current?.abort()
    setError('')
    if (isLast) {
      onFinishInput()
    } else {
      setCurrentIndex((i) => i + 1)
    }
  }

  if (!current) return null

  return (
    <div className="card drill-phase">
      <p className="note">
        問題 {currentIndex + 1} / {problems.length}（インプットフェーズ）
      </p>
      <label className="drill-problem-label">
        問題文（選択肢・解説があれば含めて貼り付け）
        <textarea
          value={current.problemText}
          onChange={(e) => updateProblem({ ...current, problemText: e.target.value })}
          onBlur={() => void saveDrillProblem(current)}
          rows={6}
          disabled={isBusy}
        />
      </label>

      <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn"
          onClick={() => void handleAskAi()}
          disabled={isBusy || !current.problemText.trim()}
        >
          AI解説を見る
        </button>
        <label className="check-label">
          <input
            type="checkbox"
            className="check"
            checked={current.understood}
            onChange={() => void handleToggleUnderstood()}
          />
          理解した
        </label>
      </div>

      {error && <p className="error-note">{error}</p>}

      {(streaming !== null || current.aiExplanation) && (
        <div className="drill-explanation">
          <ReactMarkdown>{streaming !== null ? streaming || '…' : current.aiExplanation}</ReactMarkdown>
        </div>
      )}

      <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>
        <button type="button" className="btn btn-ghost" onClick={handleNext} disabled={isBusy}>
          {isLast ? 'テストに進む' : '次の問題へ'}
        </button>
      </div>
    </div>
  )
}
