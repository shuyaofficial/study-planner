import { useState } from 'react'
import { clearAllData } from '../../lib/db'
import { getApiKey, getModel, setApiKey, setModel } from '../../lib/settings'
import { DEFAULT_MODEL, MODELS } from '../../lib/anthropic'

export default function SettingsView() {
  const [apiKeyInput, setApiKeyInput] = useState(() => getApiKey())
  const [showKey, setShowKey] = useState(false)
  const [model, setModelState] = useState(() => getModel() || DEFAULT_MODEL)
  const [notice, setNotice] = useState('')

  function handleSave() {
    setApiKey(apiKeyInput.trim())
    setModel(model)
    setNotice('保存しました。')
  }

  async function handleClearAll() {
    if (!window.confirm('教材・計画・チャットログをすべて削除します。よろしいですか？')) return
    if (!window.confirm('この操作は取り消せません。本当に削除しますか？')) return
    await clearAllData()
    setNotice('すべてのデータを削除しました。')
  }

  return (
    <div>
      <section className="section">
        <h2>Anthropic APIキー</h2>
        <div className="card">
          <p className="note" style={{ marginTop: 0 }}>
            AIチャット機能には、あなた自身のAnthropic APIキーが必要です（
            <a href="https://platform.claude.com/" target="_blank" rel="noopener noreferrer">
              platform.claude.com
            </a>
            で発行）。キーは<strong>この端末のブラウザ内（localStorage）にのみ</strong>
            保存され、送信先は api.anthropic.com だけです。共有端末では保存しないでください。
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKeyInput}
              placeholder="sk-ant-..."
              autoComplete="off"
              onChange={(e) => setApiKeyInput(e.target.value)}
              style={{ flex: '1 1 260px' }}
            />
            <button type="button" className="btn btn-ghost" onClick={() => setShowKey(!showKey)}>
              {showKey ? '隠す' : '表示'}
            </button>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>モデル</h2>
        <div className="card">
          <select value={model} onChange={(e) => setModelState(e.target.value)}>
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <p className="note">
            普段はSonnet、コストを抑えたいときはHaiku、難しい内容の解説にはOpusがおすすめです。
          </p>
        </div>
      </section>

      <div style={{ marginTop: 'var(--space-3)', display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
        <button type="button" className="btn" onClick={handleSave}>
          設定を保存
        </button>
        {notice && <span className="note">{notice}</span>}
      </div>

      <section className="section">
        <h2>データ管理</h2>
        <div className="card">
          <p className="note" style={{ marginTop: 0 }}>
            教材・計画・ログはすべてこの端末のブラウザ（IndexedDB）に保存されています。
            ブラウザのサイトデータ削除で消えるため、大事なログはログタブからJSONエクスポートしてください。
          </p>
          <button type="button" className="btn btn-danger" onClick={() => void handleClearAll()}>
            すべてのデータを削除
          </button>
        </div>
      </section>
    </div>
  )
}
