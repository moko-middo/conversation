import { useEffect, useMemo, useState } from 'react'
import { Analysis } from './components/Analysis'
import { Earnings } from './components/Earnings'
import { GeminiSettings } from './components/GeminiSettings'
import { History } from './components/History'
import { Practice } from './components/Practice'
import { SyncSettings, useSyncConfig } from './components/SyncSettings'
import { useLocalStorage } from './hooks/useLocalStorage'
import { useNewVersion } from './hooks/useNewVersion'
import { SESSIONS, type Session } from './lib/conversation'
import { earningLedger, yen } from './lib/earnings'
import { syncNow } from './lib/sync'

type Tab = 'practice' | 'analysis' | 'history' | 'settings' | 'rewards' // rewards は💰ボタンから開くページ

const TABS: [Tab, string][] = [
  ['practice', '練習'],
  ['analysis', '分析'],
  ['history', '履歴'],
  ['settings', '設定'],
]

export default function App() {
  const [tab, setTab] = useState<Tab>('practice')
  const [sessions, setSessions] = useLocalStorage<Session[]>(SESSIONS, [])
  const ledger = useMemo(() => earningLedger(sessions), [sessions])
  const earned = ledger.reduce((s, e) => s + e.amount, 0)
  const sync = useSyncConfig()
  const updateReady = useNewVersion()

  // GitHub との同期: 開いたとき・電波が戻ったとき・アプリを離れたとき
  useEffect(() => {
    void syncNow()
    const onHide = () => document.visibilityState === 'hidden' && void syncNow()
    const onOnline = () => void syncNow()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  return (
    <div className="app">
      <header className="header">
        <div className="header-row">
          <h1>
            英会話<span>ドリル</span>
          </h1>
          <button className="balance-chip" onClick={() => setTab('rewards')} aria-label="かせいだお金">
            💰 {yen(earned)}
          </button>
        </div>
      </header>
      {updateReady && (
        <button className="update-banner" onClick={() => location.reload()}>
          ✨ 新しい版が届きました。タップして更新
        </button>
      )}
      {sync?.error && (
        <button className="sync-warning" onClick={() => setTab('settings')}>
          ⚠️ GitHub と同期できていません（設定タブで確認）
        </button>
      )}
      <nav className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>

      {tab === 'rewards' ? (
        <Earnings ledger={ledger} onBack={() => setTab('practice')} />
      ) : tab === 'analysis' ? (
        <Analysis sessions={sessions} />
      ) : tab === 'history' ? (
        <History sessions={sessions} />
      ) : tab === 'settings' ? (
        <>
          <SyncSettings />
          <GeminiSettings />
        </>
      ) : (
        <Practice sessions={sessions} setSessions={setSessions} />
      )}
    </div>
  )
}
