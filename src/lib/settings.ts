// 設定は localStorage のみに保存する（この端末のブラウザから外に出ない）。
// APIキーは BYOK 方式: 静的ホスティングのためサーバー保管という選択肢がなく、
// 端末ローカル保存とのトレードオフを設定画面・READMEに明記している。

import { DEFAULT_TUTOR_PERSONA } from '../features/drill/persona'

const KEY_API_KEY = 'studyPlanner.apiKey'
const KEY_MODEL = 'studyPlanner.model'
const KEY_ACTIVE_MATERIAL = 'studyPlanner.activeMaterialId'
const KEY_CONNECTION_MODE = 'studyPlanner.connectionMode'
const KEY_TUTOR_PERSONA = 'studyPlanner.tutorPersona'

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

// 演習のAI家庭教師ペルソナ。未設定なら既定（persona.ts の単一の真実源）を返す。
// BatchRunner は送信のたびにこの getter を読むので、設定変更が即次の解説に反映される。
export function getTutorPersona(): string {
  return localStorage.getItem(KEY_TUTOR_PERSONA) || DEFAULT_TUTOR_PERSONA
}

// 空文字を渡すとキーを消して既定に戻す（設定画面の「既定に戻す」で使う）。
export function setTutorPersona(value: string): void {
  const trimmed = value.trim()
  if (trimmed) {
    localStorage.setItem(KEY_TUTOR_PERSONA, trimmed)
  } else {
    localStorage.removeItem(KEY_TUTOR_PERSONA)
  }
}
