import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { ChatMessage, Material, Plan } from '../../lib/types'
import { addMessage, getPages, listMaterials, listPlans, newId, saveSession } from '../../lib/db'
import { getActiveMaterialId, getApiKey, getConnectionMode, getModel } from '../../lib/settings'
import { DEFAULT_MODEL, runChat, toUserErrorMessage, type ChatTurn } from '../../lib/anthropic'
import { buildContext, wrapAsSystemContext, type ContextSelection } from './contextBuilder'
import { todayStr } from '../planner/schedule'
import './chat.css'

type ContextMode = 'today' | 'range' | 'auto' | 'none'

const HISTORY_LIMIT = 20 // 直近の往復のみ送信してコストを抑える

const QUICK_ACTIONS = [
  '今日の範囲をわかりやすく解説して',
  '今日の範囲から小テストを5問出して。解答と解説は最後にまとめて',
  '今日の範囲の要点を箇条書きでまとめて',
]

function todayRangeOf(plan: Plan | undefined): { startPage: number; endPage: number } | null {
  if (!plan) return null
  const today = todayStr()
  const items = plan.items.filter((i) => i.date === today)
  const targets = items.length > 0 ? items : plan.items.filter((i) => !i.done).slice(0, 1)
  if (targets.length === 0) return null
  return {
    startPage: Math.min(...targets.map((i) => i.startPage)),
    endPage: Math.max(...targets.map((i) => i.endPage)),
  }
}

export default function ChatView() {
  const [materials, setMaterials] = useState<Material[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [materialId, setMaterialId] = useState(() => getActiveMaterialId())
  const [contextMode, setContextMode] = useState<ContextMode>('today')
  const [rangeStart, setRangeStart] = useState(1)
  const [rangeEnd, setRangeEnd] = useState(10)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [streamingText, setStreamingText] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const logEndRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [ms, ps] = await Promise.all([listMaterials(), listPlans()])
      if (cancelled) return
      setMaterials(ms)
      setPlans(ps)
      setMaterialId((current) => (current && ms.some((m) => m.id === current) ? current : (ms[0]?.id ?? '')))
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // タブ離脱（アンマウント）時はストリーミングを中断してAPI消費を止める
  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    // ユーザーが上へスクロールして読んでいる最中は自動スクロールしない
    const nearBottom =
      window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240
    if (nearBottom) {
      logEndRef.current?.scrollIntoView({ block: 'end' })
    }
  }, [messages, streamingText])

  const material = materials.find((m) => m.id === materialId)
  const plan = plans.find((p) => p.materialId === materialId)
  const isBusy = streamingText !== null

  async function buildMaterialContext(queryText: string): Promise<string | null> {
    if (!material || contextMode === 'none') return null
    let selection: ContextSelection
    if (contextMode === 'today') {
      const range = todayRangeOf(plan)
      if (!range) return null
      selection = { type: 'range', ...range }
    } else if (contextMode === 'range') {
      selection = { type: 'range', startPage: rangeStart, endPage: rangeEnd }
    } else {
      selection = { type: 'auto', query: queryText }
    }
    const pages = await getPages(material.id)
    const built = buildContext(pages, selection)
    if (built.text.length === 0) return null
    return wrapAsSystemContext(material.name, built)
  }

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isBusy) return
    setError('')

    const mode = getConnectionMode()
    const apiKey = getApiKey()
    if (mode === 'api' && !apiKey) {
      setError('APIキーが未設定です。設定タブでAnthropic APIキーを登録するか、接続モードを「ローカルCLI」に切り替えてください。')
      return
    }

    const model = getModel() || DEFAULT_MODEL
    const now = Date.now()

    let currentSessionId = sessionId
    if (!currentSessionId) {
      currentSessionId = newId()
      setSessionId(currentSessionId)
      await saveSession({
        id: currentSessionId,
        materialId: material?.id ?? null,
        title: trimmed.slice(0, 40),
        model,
        kind: 'chat',
        createdAt: now,
        updatedAt: now,
      })
    }

    const userMessage: ChatMessage = {
      id: newId(),
      sessionId: currentSessionId,
      role: 'user',
      content: trimmed,
      timestamp: now,
    }
    await addMessage(userMessage)
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setInput('')
    setStreamingText('')

    const controller = new AbortController()
    abortRef.current = controller
    let acc = ''

    async function persistAssistant(content: string) {
      const assistantMessage: ChatMessage = {
        id: newId(),
        sessionId: currentSessionId!,
        role: 'assistant',
        content,
        timestamp: Date.now(),
      }
      await addMessage(assistantMessage)
      await saveSession({
        id: currentSessionId!,
        materialId: material?.id ?? null,
        title: nextMessages[0]?.content.slice(0, 40) ?? trimmed.slice(0, 40),
        model,
        kind: 'chat',
        createdAt: nextMessages[0]?.timestamp ?? now,
        updatedAt: Date.now(),
      })
      setMessages([...nextMessages, assistantMessage])
    }

    try {
      const materialContext = await buildMaterialContext(trimmed)
      const history: ChatTurn[] = nextMessages
        .slice(-HISTORY_LIMIT)
        .map((m) => ({ role: m.role, content: m.content }))

      const finalText = await runChat(mode, {
        apiKey,
        model,
        materialContext,
        history,
        signal: controller.signal,
        onDelta: (delta) => {
          acc += delta
          setStreamingText(acc)
        },
      })
      await persistAssistant(finalText)
    } catch (e) {
      // 途中まで受信した応答は破棄せず、切断された旨を付けて保存する
      if (acc) {
        await persistAssistant(`${acc}\n\n---\n（この応答は通信の中断により途中で終了しました）`)
      }
      if (!controller.signal.aborted) {
        setError(toUserErrorMessage(e))
      }
    } finally {
      abortRef.current = null
      setStreamingText(null)
    }
  }

  function startNewChat() {
    abortRef.current?.abort()
    setSessionId(null)
    setMessages([])
    setError('')
  }

  if (materials.length === 0) {
    return (
      <div className="empty-state section">
        <p>チャットで参照する教材がまだありません。先に教材タブからPDFを追加してください。</p>
        <a className="btn" href="#materials">
          教材を追加する
        </a>
      </div>
    )
  }

  return (
    <div>
      <section className="section">
        <h2>学習サポートチャット</h2>

        <div className="context-bar">
          <label>
            教材:{' '}
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} disabled={isBusy}>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            参照範囲:{' '}
            <select
              value={contextMode}
              onChange={(e) => setContextMode(e.target.value as ContextMode)}
              disabled={isBusy}
            >
              <option value="today">今日の範囲{!todayRangeOf(plan) ? '（計画なし）' : ''}</option>
              <option value="range">ページ指定</option>
              <option value="auto">質問から自動選択</option>
              <option value="none">教材を参照しない</option>
            </select>
          </label>
          {contextMode === 'range' && (
            <label>
              p.
              <input
                type="number"
                min={1}
                max={material?.pageCount ?? 9999}
                value={rangeStart}
                onChange={(e) => setRangeStart(Number(e.target.value))}
              />
              –
              <input
                type="number"
                min={1}
                max={material?.pageCount ?? 9999}
                value={rangeEnd}
                onChange={(e) => setRangeEnd(Number(e.target.value))}
              />
            </label>
          )}
          {messages.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={startNewChat} disabled={isBusy}>
              新しいチャット
            </button>
          )}
        </div>

        <div className="quick-actions">
          {QUICK_ACTIONS.map((action) => (
            <button key={action} type="button" onClick={() => void send(action)} disabled={isBusy}>
              {action}
            </button>
          ))}
        </div>

        <div className="chat-log" aria-live="polite">
          {messages.length === 0 && streamingText === null && (
            <p className="note">
              教材の内容について質問したり、小テストを出してもらったりできます。会話はこの端末に自動保存されます。
            </p>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`chat-turn ${m.role}`}>
              <div className="chat-speaker">{m.role === 'user' ? 'あなた' : 'AI'}</div>
              <div className="chat-body">
                {m.role === 'assistant' ? <ReactMarkdown>{m.content}</ReactMarkdown> : m.content}
              </div>
            </div>
          ))}
          {streamingText !== null && (
            <div className="chat-turn assistant">
              <div className="chat-speaker">AI（応答中…）</div>
              <div className="chat-body">
                {streamingText ? <ReactMarkdown>{streamingText}</ReactMarkdown> : '…'}
              </div>
            </div>
          )}
          <div ref={logEndRef} />
        </div>

        {error && <p className="error-note">{error}</p>}

        <div className="chat-composer">
          <textarea
            value={input}
            placeholder="ここがわからないから解説して…"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void send(input)
              }
            }}
            disabled={isBusy}
          />
          <button type="button" className="btn" onClick={() => void send(input)} disabled={isBusy || !input.trim()}>
            送信
          </button>
        </div>
        <p className="note">⌘+Enter でも送信できます。チャット時のみ、参照範囲の教材テキストがAnthropic APIに送信されます。</p>
      </section>
    </div>
  )
}
