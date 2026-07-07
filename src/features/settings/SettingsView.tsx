import { useState } from 'react'
import { clearAllData } from '../../lib/db'
import {
  getApiKey,
  getConnectionMode,
  getModel,
  getTutorPersona,
  setApiKey,
  setConnectionMode,
  setModel,
  setTutorPersona,
  type ConnectionMode,
} from '../../lib/settings'
import { DEFAULT_MODEL, MODELS } from '../../lib/anthropic'
import { DEFAULT_TUTOR_PERSONA } from '../drill/persona'

export default function SettingsView() {
  const [apiKeyInput, setApiKeyInput] = useState(() => getApiKey())
  const [showKey, setShowKey] = useState(false)
  const [model, setModelState] = useState(() => getModel() || DEFAULT_MODEL)
  const [mode, setModeState] = useState<ConnectionMode>(() => getConnectionMode())
  const [persona, setPersonaState] = useState(() => getTutorPersona())
  const [notice, setNotice] = useState('')

  function handleSave() {
    setApiKey(apiKeyInput.trim())
    setModel(model)
    setConnectionMode(mode)
    setTutorPersona(persona)
    setNotice('保存しました。')
  }

  async function handleClearAll() {
    if (!window.confirm('教材・計画・チャットログ・演習データをすべて削除します。よろしいですか？')) return
    if (!window.confirm('この操作は取り消せません。本当に削除しますか？')) return
    await clearAllData()
    setNotice('すべてのデータを削除しました。')
  }

  return (
    <div>
      <section className="section">
        <h2>AIの接続方法</h2>
        <div className="card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <label
              aria-label="Anthropic APIキーで接続"
              style={{ display: 'flex', gap: '0.6em', alignItems: 'flex-start', cursor: 'pointer' }}
            >
              <input
                type="radio"
                name="connection-mode"
                className="check"
                checked={mode === 'api'}
                onChange={() => setModeState('api')}
              />
              <span>
                <strong>Anthropic APIキー</strong>
                <span className="note" style={{ display: 'block' }}>
                  公開版（GitHub Pages）やスマホで使う方法。従量課金。下のAPIキー設定が必要。
                </span>
              </span>
            </label>
            <label
              aria-label="ローカルCLI（Claudeサブスクリプション）で接続"
              style={{ display: 'flex', gap: '0.6em', alignItems: 'flex-start', cursor: 'pointer' }}
            >
              <input
                type="radio"
                name="connection-mode"
                className="check"
                checked={mode === 'local'}
                onChange={() => setModeState('local')}
              />
              <span>
                <strong>ローカルCLI（Claudeサブスクリプション）</strong>
                <span className="note" style={{ display: 'block' }}>
                  APIキー不要・追加課金なし。Macのターミナルでアプリのフォルダから
                  <code> npm run local </code>を実行し、表示される
                  <code> http://127.0.0.1:8788/study-planner/ </code>で開いた場合のみ使えます。
                </span>
              </span>
            </label>
          </div>
        </div>
      </section>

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

      <section className="section">
        <h2>AI家庭教師（演習）</h2>
        <div className="card">
          <p className="note" style={{ marginTop: 0 }}>
            演習タブでAIに解説させるときの役割設定（システムプロンプト）です。問題文を貼るだけで、
            この指示が裏側で自動的に適用されるので、毎回指示文を打つ必要がありません。
            自分に合う説明のクセに調整できます。「既定に戻す」で標準の家庭教師に戻せます。
          </p>
          <textarea
            value={persona}
            onChange={(e) => setPersonaState(e.target.value)}
            rows={8}
            style={{ width: '100%' }}
            aria-label="AI家庭教師の役割設定"
          />
          <div style={{ marginTop: 'var(--space-2)' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPersonaState(DEFAULT_TUTOR_PERSONA)}
            >
              既定に戻す
            </button>
          </div>
        </div>
      </section>

      <div style={{ marginTop: 'var(--space-3)', display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
        <button type="button" className="btn" onClick={handleSave}>
          設定を保存
        </button>
        {notice && <span className="note">{notice}</span>}
      </div>

      <section className="section">
        <h2>ヘルプ</h2>
        <div className="card">
          <p style={{ margin: 0 }}>
            <a href="manual.html" target="_blank" rel="noopener noreferrer">
              📖 使い方ガイドを開く
            </a>
            <span className="note" style={{ display: 'block' }}>
              セットアップから毎日の使い方・よくある質問まで
            </span>
          </p>
        </div>
      </section>

      <section className="section">
        <h2>データ管理</h2>
        <div className="card">
          <p className="note" style={{ marginTop: 0 }}>
            教材・計画・ログ・演習の記録はすべてこの端末のブラウザ（IndexedDB）に保存されています。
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
