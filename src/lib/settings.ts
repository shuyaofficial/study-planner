// 設定は localStorage のみに保存する（この端末のブラウザから外に出ない）。
// APIキーは BYOK 方式: 静的ホスティングのためサーバー保管という選択肢がなく、
// 端末ローカル保存とのトレードオフを設定画面・READMEに明記している。

const KEY_API_KEY = 'studyPlanner.apiKey'
const KEY_MODEL = 'studyPlanner.model'
const KEY_ACTIVE_MATERIAL = 'studyPlanner.activeMaterialId'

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
