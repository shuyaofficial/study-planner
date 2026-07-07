import { useEffect, useState } from 'react'
import MaterialsView from './features/materials/MaterialsView'
import PlannerView from './features/planner/PlannerView'
import DrillView from './features/drill/DrillView'
import ChatView from './features/chat/ChatView'
import LogsView from './features/logs/LogsView'
import SettingsView from './features/settings/SettingsView'

const TABS = [
  { id: 'plan', label: '計画' },
  { id: 'materials', label: '教材' },
  { id: 'drill', label: '演習' },
  { id: 'chat', label: 'チャット' },
  { id: 'logs', label: 'ログ' },
  { id: 'settings', label: '設定' },
] as const

type TabId = (typeof TABS)[number]['id']

function currentTab(): TabId {
  const hash = window.location.hash.replace('#', '')
  const found = TABS.find((t) => t.id === hash)
  return found ? found.id : 'plan'
}

export default function App() {
  const [tab, setTab] = useState<TabId>(() => currentTab())

  useEffect(() => {
    const onHashChange = () => setTab(currentTab())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1 className="app-title">
          学習手帳<small>STUDY PLANNER</small>
        </h1>
        <nav className="tab-nav" aria-label="メインナビゲーション">
          {TABS.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className={tab === t.id ? 'active' : undefined}
              aria-current={tab === t.id ? 'page' : undefined}
            >
              {t.label}
            </a>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'plan' && <PlannerView />}
        {tab === 'materials' && <MaterialsView />}
        {tab === 'drill' && <DrillView />}
        {tab === 'chat' && <ChatView />}
        {tab === 'logs' && <LogsView />}
        {tab === 'settings' && <SettingsView />}
      </main>
    </div>
  )
}
