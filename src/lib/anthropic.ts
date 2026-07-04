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
}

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

export async function streamChat(options: StreamChatOptions): Promise<string> {
  const { default: Anthropic } = await loadSdk()
  const client = new Anthropic({
    apiKey: options.apiKey,
    dangerouslyAllowBrowser: true,
    defaultHeaders: { 'anthropic-dangerous-direct-browser-access': 'true' },
  })

  // キャッシュ効率のため、安定部（基本指示→教材コンテキスト）を先頭に置き、
  // 教材ブロック末尾に cache_control を付けて連続チャットの入力コストを下げる。
  const system: AnthropicType.TextBlockParam[] = [{ type: 'text', text: BASE_SYSTEM }]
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
        messages: options.history.map((turn) => ({ role: turn.role, content: turn.content })),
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
