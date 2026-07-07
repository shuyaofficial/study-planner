import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { ChatMessage, Material, PageText, Plan } from '../../lib/types'
import {
  addMessage,
  getPageImage,
  getPageImagesByMaterial,
  getPages,
  listMaterials,
  listPlans,
  newId,
  saveSession,
} from '../../lib/db'
import { getActiveMaterialId, getApiKey, getConnectionMode, getModel } from '../../lib/settings'
import { DEFAULT_MODEL, runChat, toUserErrorMessage, type ChatTurn } from '../../lib/anthropic'
import { buildContext, wrapAsSystemContext, type ContextSelection } from './contextBuilder'
import { todayStr } from '../planner/schedule'
import './chat.css'

type ContextMode = 'today' | 'range' | 'auto' | 'none'

const HISTORY_LIMIT = 20 // 直近の往復のみ送信してコストを抑える
const MAX_VISION_IMAGES = 3

const EMPTY_TEXT_WARNING =
  '選択範囲に読めるテキストがありません。スキャンPDFの場合は教材タブで『OCR索引をインポート』してください。'

interface MaterialContextResult {
  context: string | null
  // range/today でページ自体は存在するのに抽出テキストが空だった場合に true（スキャンPDF警告用）
  hasUnreadableRange: boolean
  pagesInSelection: PageText[]
}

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
  const [emptyTextWarning, setEmptyTextWarning] = useState(false)
  const [hasPageImages, setHasPageImages] = useState(false)
  const [useVision, setUseVision] = useState(false)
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

  // 教材切り替え時、その教材にページ画像（OCR索引の取り込み）があるかを確認する。
  // Vision添付は「APIモード＋画像付き教材」の組み合わせでのみ有効化する。
  useEffect(() => {
    let cancelled = false
    if (!materialId) {
      setHasPageImages(false)
      return
    }
    void (async () => {
      const images = await getPageImagesByMaterial(materialId)
      if (!cancelled) setHasPageImages(images.length > 0)
    })()
    return () => {
      cancelled = true
    }
  }, [materialId])

  // 切り替え条件を満たさなくなったら、チェック状態も安全側（オフ）に戻す
  useEffect(() => {
    if (getConnectionMode() !== 'api' || !hasPageImages) {
      setUseVision(false)
    }
  }, [materialId, hasPageImages])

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
  const visionAvailable = getConnectionMode() === 'api' && hasPageImages

  async function buildMaterialContext(queryText: string): Promise<MaterialContextResult> {
    const empty: MaterialContextResult = { context: null, hasUnreadableRange: false, pagesInSelection: [] }
    if (!material || contextMode === 'none') return empty
    let selection: ContextSelection
    if (contextMode === 'today') {
      const range = todayRangeOf(plan)
      if (!range) return empty
      selection = { type: 'range', ...range }
    } else if (contextMode === 'range') {
      selection = { type: 'range', startPage: rangeStart, endPage: rangeEnd }
    } else {
      selection = { type: 'auto', query: queryText }
    }
    const pages = await getPages(material.id)
    const built = buildContext(pages, selection)
    if (built.text.length > 0) {
      return {
        context: wrapAsSystemContext(material.name, built),
        hasUnreadableRange: false,
        pagesInSelection: pages.filter((p) => built.pagesUsed.includes(p.pageNumber)),
      }
    }
    // range/today で指定範囲にページ自体は存在するのにテキストが空 → スキャンPDF未OCRの疑い
    if (selection.type === 'range') {
      const pagesInRange = pages.filter(
        (p) => p.pageNumber >= selection.startPage && p.pageNumber <= selection.endPage,
      )
      if (pagesInRange.length > 0) {
        return { context: null, hasUnreadableRange: true, pagesInSelection: pagesInRange }
      }
    }
    return empty
  }

  // 図中心（lowText）ページを優先し、なければ先頭ページから最大3枚まで画像を取得する
  async function collectVisionImages(pages: PageText[]): Promise<{ base64: string }[]> {
    if (!material) return []
    const lowTextPages = pages.filter((p) => p.lowText)
    const targetPages = (lowTextPages.length > 0 ? lowTextPages : pages)
      .slice(0, MAX_VISION_IMAGES)
      .map((p) => p.pageNumber)
    const images = await Promise.all(
      targetPages.map((pageNumber) => getPageImage(material.id, pageNumber)),
    )
    return images
      .filter((img): img is NonNullable<typeof img> => img !== undefined)
      .map((img) => ({ base64: img.jpegBase64 }))
  }

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isBusy) return
    setError('')
    setEmptyTextWarning(false)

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
      if (materialContext.hasUnreadableRange) {
        setEmptyTextWarning(true)
      }
      const history: ChatTurn[] = nextMessages
        .slice(-HISTORY_LIMIT)
        .map((m) => ({ role: m.role, content: m.content }))

      const canSendImages = mode === 'api' && useVision && hasPageImages
      const images = canSendImages ? await collectVisionImages(materialContext.pagesInSelection) : []

      const finalText = await runChat(mode, {
        apiKey,
        model,
        materialContext: materialContext.context,
        history,
        signal: controller.signal,
        images: images.length > 0 ? images : undefined,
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

        <div className="vision-toggle">
          <label className={visionAvailable ? '' : 'is-disabled'}>
            <input
              type="checkbox"
              checked={useVision}
              disabled={!visionAvailable || isBusy}
              onChange={(e) => setUseVision(e.target.checked)}
            />{' '}
            図も一緒に送る（API方式のみ）
          </label>
          {!visionAvailable && (
            <p className="note">図の送信はAPI方式＋画像付きで取り込んだ教材のみ対応です</p>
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

        {emptyTextWarning && <p className="note">{EMPTY_TEXT_WARNING}</p>}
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
