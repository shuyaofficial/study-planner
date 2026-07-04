import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { ChatMessage, ChatSession, Material } from '../../lib/types'
import {
  addMessage,
  deleteSession,
  exportLogs,
  getAllMessages,
  getMessages,
  importLogs,
  listMaterials,
  listSessions,
  newId,
  saveSession,
  type LogExport,
} from '../../lib/db'
import { getApiKey, getConnectionMode, getModel } from '../../lib/settings'
import { DEFAULT_MODEL, runChat, toUserErrorMessage } from '../../lib/anthropic'

const ANALYSIS_MESSAGE_LIMIT = 100

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function LogsView() {
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [expandedMessages, setExpandedMessages] = useState<ChatMessage[]>([])
  const [query, setQuery] = useState('')
  const [matchedSessionIds, setMatchedSessionIds] = useState<Set<string> | null>(null)
  const [analysisText, setAnalysisText] = useState<string | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const refreshSeq = useRef(0)

  useEffect(() => {
    void refresh()
  }, [])

  // タブ離脱時は分析ストリーミングを中断してAPI消費を止める
  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  async function refresh() {
    const seq = ++refreshSeq.current
    const [ss, ms] = await Promise.all([listSessions(), listMaterials()])
    if (seq !== refreshSeq.current) return
    setSessions(ss)
    setMaterials(ms)
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const q = query.trim().toLowerCase()
      if (!q) {
        setMatchedSessionIds(null)
        return
      }
      const all = await getAllMessages()
      const ids = new Set(
        all.filter((m) => m.content.toLowerCase().includes(q)).map((m) => m.sessionId),
      )
      for (const s of sessions) {
        if (s.title.toLowerCase().includes(q)) ids.add(s.id)
      }
      if (!cancelled) setMatchedSessionIds(ids)
    })()
    return () => {
      cancelled = true
    }
  }, [query, sessions])

  async function toggleExpand(id: string) {
    if (expandedId === id) {
      setExpandedId(null)
      setExpandedMessages([])
      return
    }
    setExpandedId(id)
    setExpandedMessages(await getMessages(id))
  }

  async function handleDelete(session: ChatSession) {
    if (!window.confirm(`「${session.title}」のログを削除しますか？`)) return
    await deleteSession(session.id)
    if (expandedId === session.id) setExpandedId(null)
    await refresh()
  }

  async function handleExport() {
    const data = await exportLogs()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `study-planner-logs-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function handleImport(file: File) {
    setError('')
    setNotice('')
    try {
      const data = JSON.parse(await file.text()) as LogExport
      const count = await importLogs(data)
      setNotice(`${count}件のセッションを取り込みました。`)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'インポートに失敗しました。')
    } finally {
      if (importRef.current) importRef.current.value = ''
    }
  }

  async function runWeakPointAnalysis() {
    setError('')
    const mode = getConnectionMode()
    const apiKey = getApiKey()
    if (mode === 'api' && !apiKey) {
      setError('APIキーが未設定です。設定タブで登録するか、接続モードを「ローカルCLI」に切り替えてください。')
      return
    }
    const all = await getAllMessages()
    const questions = all
      .filter((m) => m.role === 'user')
      .slice(-ANALYSIS_MESSAGE_LIMIT)
      .map((m) => `- [${formatDateTime(m.timestamp)}] ${m.content.replace(/\n+/g, ' ')}`)
    if (questions.length < 3) {
      setError('分析にはある程度のチャット履歴が必要です（質問3件以上）。')
      return
    }

    const prompt = `以下は私が学習チャットでAIに投げた質問の履歴です。質問の傾向から苦手分野を分析してください。
出力: ①苦手と思われる分野トップ3（根拠となる質問例つき） ②見落としがちなパターン ③今後1週間の重点復習アドバイス

${questions.join('\n')}`

    setAnalysisText('')
    setIsAnalyzing(true)
    const controller = new AbortController()
    abortRef.current = controller
    let acc = ''
    try {
      const model = getModel() || DEFAULT_MODEL
      const finalText = await runChat(mode, {
        apiKey,
        model,
        materialContext: null,
        history: [{ role: 'user', content: prompt }],
        signal: controller.signal,
        onDelta: (delta) => {
          acc += delta
          setAnalysisText(acc)
        },
      })
      const now = Date.now()
      const analysisSessionId = newId()
      await saveSession({
        id: analysisSessionId,
        materialId: null,
        title: `苦手分析 ${new Date(now).toLocaleDateString('ja-JP')}`,
        model,
        kind: 'analysis',
        createdAt: now,
        updatedAt: now,
      })
      await addMessage({
        id: newId(),
        sessionId: analysisSessionId,
        role: 'assistant',
        content: finalText,
        timestamp: now,
      })
      await refresh()
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(toUserErrorMessage(e))
      }
      // 部分的に受信できていれば表示は残す（保存はしない）
      if (!acc) setAnalysisText(null)
    } finally {
      abortRef.current = null
      setIsAnalyzing(false)
    }
  }

  const materialName = (id: string | null) =>
    id ? (materials.find((m) => m.id === id)?.name ?? '（削除済み教材）') : ''

  const visibleSessions = matchedSessionIds
    ? sessions.filter((s) => matchedSessionIds.has(s.id))
    : sessions

  return (
    <div>
      <section className="section">
        <h2>対話ログ</h2>
        <div
          style={{
            display: 'flex',
            gap: 'var(--space-2)',
            flexWrap: 'wrap',
            alignItems: 'center',
            marginBottom: 'var(--space-3)',
          }}
        >
          <input
            type="search"
            placeholder="ログを検索…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: '1 1 200px' }}
          />
          <button type="button" className="btn btn-ghost" onClick={() => void handleExport()}>
            JSONエクスポート
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => importRef.current?.click()}>
            インポート
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void handleImport(file)
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => void runWeakPointAnalysis()}
            disabled={isAnalyzing}
          >
            苦手分野をAI分析
          </button>
        </div>

        {notice && <p className="note">{notice}</p>}
        {error && <p className="error-note">{error}</p>}

        {analysisText !== null && (
          <div className="card" style={{ marginBottom: 'var(--space-3)', borderLeft: '4px solid var(--red-pen)' }}>
            <h3 style={{ fontSize: 'var(--text-base)', marginBottom: 'var(--space-1)' }}>苦手分析</h3>
            {analysisText === '' ? (
              <p className="note">分析中…</p>
            ) : (
              <ReactMarkdown>{analysisText}</ReactMarkdown>
            )}
          </div>
        )}

        {visibleSessions.length === 0 ? (
          <div className="empty-state">
            <p>{query ? '検索に一致するログがありません。' : 'まだログがありません。チャットで質問すると自動保存されます。'}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            {visibleSessions.map((s) => (
              <div key={s.id} className="card" style={{ padding: 'var(--space-2)' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => void toggleExpand(s.id)}
                    aria-expanded={expandedId === s.id}
                    aria-controls={`session-${s.id}-messages`}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      font: 'inherit',
                      color: 'var(--indigo)',
                      textAlign: 'left',
                      flex: '1 1 auto',
                    }}
                  >
                    {expandedId === s.id ? '▾' : '▸'} {s.title}
                  </button>
                  {s.kind === 'analysis' && (
                    <span style={{ color: 'var(--red-pen)', fontSize: 'var(--text-sm)' }}>苦手分析</span>
                  )}
                  <span className="note">{materialName(s.materialId)}</span>
                  <span className="note">{formatDateTime(s.updatedAt)}</span>
                  <button type="button" className="btn btn-danger" onClick={() => void handleDelete(s)}>
                    削除
                  </button>
                </div>
                {expandedId === s.id && (
                  <div className="chat-log" id={`session-${s.id}-messages`}>
                    {expandedMessages.map((m) => (
                      <div key={m.id} className={`chat-turn ${m.role}`}>
                        <div className="chat-speaker">
                          {m.role === 'user' ? 'あなた' : 'AI'}・{formatDateTime(m.timestamp)}
                        </div>
                        <div className="chat-body">
                          {m.role === 'assistant' ? <ReactMarkdown>{m.content}</ReactMarkdown> : m.content}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
