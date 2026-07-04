// 設定は localStorage のみに保存する（この端末のブラウザから外に出ない）。
// APIキーは BYOK 方式: 静的ホスティングのためサーバー保管という選択肢がなく、
// 端末ローカル保存とのトレードオフを設定画面・READMEに明記している。

const KEY_API_KEY = 'studyPlanner.apiKey'
const KEY_MODEL = 'studyPlanner.model'
const KEY_ACTIVE_MATERIAL = 'studyPlanner.activeMaterialId'
const KEY_CONNECTION_MODE = 'studyPlanner.connectionMode'

// 'api'   = Anthropic APIキーで直接呼ぶ（公開版・スマホでも使える）
// 'local' = 同一オリジンの /chat 経由で claude CLI（サブスク）を使う（npm run local 時のみ）
export type ConnectionMode = 'api' | 'local'

export function getConnectionMode(): ConnectionMode {
  return localStorage.getItem(KEY_CONNECTION_MODE) === 'local' ? 'local' : 'api'
}

export function setConnectionMode(mode: ConnectionMode): void {
  localStorage.setItem(KEY_CONNECTION_MODE, mode)
}

export function getApiKey(): string {
  return localStorage.getItem(KEY_API_KEY) ?? ''
}

export function setApiKey(value: string): void {
  if (value) {
    localStorage.setItem(KEY_API_KEY, value)
  } else {
    localStorage.removeItem(KEY_API_KEY)
  }
}

export function getModel(): string {
  return localStorage.getItem(KEY_MODEL) ?? ''
}

export function setModel(value: string): void {
  localStorage.setItem(KEY_MODEL, value)
}

export function getActiveMaterialId(): string {
  return localStorage.getItem(KEY_ACTIVE_MATERIAL) ?? ''
}

export function setActiveMaterialId(value: string): void {
  if (value) {
    localStorage.setItem(KEY_ACTIVE_MATERIAL, value)
  } else {
    localStorage.removeItem(KEY_ACTIVE_MATERIAL)
  }
}
