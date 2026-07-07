import type AnthropicType from '@anthropic-ai/sdk'

// BYOK: ユーザー自身のAPIキーでブラウザから直接 Anthropic API を呼ぶ。
// dangerouslyAllowBrowser はこの構成（キーは本人の端末にのみ存在）を前提に許可する。
// SDKはバンドルが大きいため、チャット送信時に初めて動的読み込みする。

export interface ModelOption {
  id: string
  label: string
}

export const MODELS: ModelOption[] = [
  { id: 'claude-sonnet-5', label: 'Claude Sonnet 5（標準・バランス型）' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5（高速・低コスト）' },
  { id: 'claude-opus-4-8', label: 'Claude Opus 4.8（最高品質・高コスト）' },
]

export const DEFAULT_MODEL = MODELS[0].id

const BASE_SYSTEM = `あなたは学習サポートAIです。ユーザーが手元の教材PDFで学習するのを手伝います。
- 教材の抜粋テキストが与えられた場合は、必ずその内容に基づいて答える。抜粋にない事柄は「教材の該当範囲には見当たらない」と明示した上で一般知識として補足する。
- 解説は具体例を交えて簡潔に。専門用語には短い補足を付ける。
- 小テストを求められたら、問題を先に全て出し、解答と解説は最後にまとめる。
- 出力はMarkdownで整形する。`

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface StreamChatOptions {
  apiKey: string
  model: string
  materialContext: string | null
  history: ChatTurn[]
  onDelta: (text: string) => void
  signal?: AbortSignal
  systemPrompt?: string
  // 図中心ページのOCR画像（JPEG data部のみ）。APIモードのみ対応、最大3枚まで最終ユーザー発言に添付する。
  images?: { base64: string }[]
}

const MAX_IMAGES = 3

type SdkModule = typeof import('@anthropic-ai/sdk')
let sdkPromise: Promise<SdkModule> | null = null

function loadSdk(): Promise<SdkModule> {
  if (!sdkPromise) {
    sdkPromise = import('@anthropic-ai/sdk')
  }
  return sdkPromise
}

function friendlyMessage(Anthropic: SdkModule['default'], error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) {
    return 'APIキーが無効です。設定タブでAPIキーを確認してください。'
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'レート制限に達しました。少し待ってから再送信してください。'
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return 'Anthropic APIに接続できませんでした。ネットワーク接続を確認してください。'
  }
  if (error instanceof Anthropic.APIError) {
    return `APIエラー（${String(error.status)}）: ${error.message}`
  }
  if (error instanceof Error) {
    return error.message
  }
  return '不明なエラーが発生しました。'
}

/**
 * history を Anthropic の messages 形式に変換する。
 * images が渡された場合のみ、最後のユーザー発言の content を配列化して画像ブロックを付ける
 * （それ以外のターンや images 未指定時は従来どおり文字列のまま＝挙動を変えない）。
 */
function buildMessages(
  history: ChatTurn[],
  images: { base64: string }[] | undefined,
): AnthropicType.MessageParam[] {
  if (!images || images.length === 0) {
    return history.map((turn) => ({ role: turn.role, content: turn.content }))
  }

  const lastUserIndex = history.map((turn) => turn.role).lastIndexOf('user')
  const imageBlocks: AnthropicType.ImageBlockParam[] = images.slice(0, MAX_IMAGES).map((img) => ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: img.base64 },
  }))

  return history.map((turn, index) => {
    if (index !== lastUserIndex) {
      return { role: turn.role, content: turn.content }
    }
    const content: AnthropicType.ContentBlockParam[] = [
      { type: 'text', text: turn.content },
      ...imageBlocks,
    ]
    return { role: turn.role, content }
  })
}

export async function streamChat(options: StreamChatOptions): Promise<string> {
  const { default: Anthropic } = await loadSdk()
  const client = new Anthropic({
    apiKey: options.apiKey,
    dangerouslyAllowBrowser: true,
    defaultHeaders: { 'anthropic-dangerous-direct-browser-access': 'true' },
  })

  // キャッシュ効率のため、安定部（基本指示→教材コンテキスト）を先頭に置き、
  // 教材ブロック末尾に cache_control を付けて連続チャットの入力コストを下げる。
  const base = options.systemPrompt ?? BASE_SYSTEM
  const system: AnthropicType.TextBlockParam[] = [{ type: 'text', text: base }]
  if (options.materialContext) {
    system.push({
      type: 'text',
      text: options.materialContext,
      cache_control: { type: 'ephemeral' },
    })
  }

  try {
    const stream = client.messages.stream(
      {
        model: options.model,
        max_tokens: 16000,
        system,
        messages: buildMessages(options.history, options.images),
      },
      { signal: options.signal },
    )

    stream.on('text', (delta) => options.onDelta(delta))

    const finalMessage = await stream.finalMessage()
    return finalMessage.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
  } catch (error) {
    throw new Error(friendlyMessage(Anthropic, error), { cause: error })
  }
}

export function toUserErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return '不明なエラーが発生しました。'
}

/* --- ローカルCLIモード（Claudeサブスクで動作） ---
   npm run local が立てる同一オリジンの /chat に投げ、ブリッジが claude CLI を
   ヘッドレス実行してNDJSONでテキスト差分を返す。APIキー不要。 */

const LOCAL_BRIDGE_HINT =
  'ローカルCLIに接続できません。ターミナルでアプリのフォルダから `npm run local` を実行し、表示される http://127.0.0.1:8788/study-planner/ を開いた画面で使ってください。'

function toCliModel(modelId: string): 'sonnet' | 'opus' | 'haiku' {
  if (modelId.includes('haiku')) return 'haiku'
  if (modelId.includes('opus')) return 'opus'
  return 'sonnet'
}

function renderHistoryAsPrompt(history: ChatTurn[]): string {
  if (history.length <= 1) return history[0]?.content ?? ''
  const lines = history.map(
    (turn) => `${turn.role === 'user' ? '【ユーザー】' : '【AI（過去のあなたの返答）】'}\n${turn.content}`,
  )
  return `これまでの会話の続きです。最後のユーザー発言に返答してください。\n\n${lines.join('\n\n')}`
}

export async function streamChatViaLocalCli(options: StreamChatOptions): Promise<string> {
  // claude CLI のヘッドレス実行はテキストのみのプロンプトしか渡せないため、
  // options.images は意図的に無視する（Vision添付はAPIモード専用）。
  const base = options.systemPrompt ?? BASE_SYSTEM
  const system = options.materialContext ? `${base}\n\n${options.materialContext}` : base

  let response: Response
  try {
    response = await fetch('/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        prompt: renderHistoryAsPrompt(options.history),
        system,
        model: toCliModel(options.model),
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error(LOCAL_BRIDGE_HINT, { cause: error })
  }
  if (!response.ok || !response.body) {
    throw new Error(LOCAL_BRIDGE_HINT)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''
  let finished = false

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      let event: { t?: string; text?: string; message?: string }
      try {
        event = JSON.parse(line) as { t?: string; text?: string; message?: string }
      } catch {
        continue
      }
      if (event.t === 'delta' && typeof event.text === 'string') {
        fullText += event.text
        options.onDelta(event.text)
      } else if (event.t === 'done') {
        finished = true
      } else if (event.t === 'error') {
        throw new Error(event.message || 'ローカルCLIでエラーが発生しました。')
      }
    }
  }
  if (!finished && !fullText) {
    throw new Error('ローカルCLIから応答が得られませんでした。')
  }
  return fullText
}

/** 接続モードに応じてAPI直叩き / ローカルCLIを振り分ける入口 */
export async function runChat(
  mode: 'api' | 'local',
  options: StreamChatOptions,
): Promise<string> {
  return mode === 'local' ? streamChatViaLocalCli(options) : streamChat(options)
}
