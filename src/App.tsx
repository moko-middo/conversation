import { useEffect, useMemo, useState } from 'react'
import { Analysis } from './components/Analysis'
import { Confetti } from './components/Confetti'
import { Earnings } from './components/Earnings'
import { GoalBar } from './components/GoalBar'
import { GeminiSettings } from './components/GeminiSettings'
import { History } from './components/History'
import { Practice } from './components/Practice'
import { SyncSettings, useSyncConfig } from './components/SyncSettings'
import { useLocalStorage } from './hooks/useLocalStorage'
import { useGoalCelebration } from './hooks/useGoalCelebration'
import { useNewVersion } from './hooks/useNewVersion'
import { dayOf, goalOf } from './lib/celebrate'
import { SESSIONS, type Session } from './lib/conversation'
import { WeekBar } from './components/WeekBar'
import { speakingDays, spokenThisWeek } from './lib/week'
import { earningLedger, spokenDays, yen } from './lib/earnings'

/** 1日の目標（何回やるか） */
const GOAL = 1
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
  const goal = goalOf(sessions.filter((s) => s.doneAt).map((s) => s.doneAt!), GOAL)
  const [sound, setSound] = useLocalStorage('conversation.sound', true)
  const celebrate = useGoalCelebration(goal.today, GOAL, sound)
  const todayEarned = ledger.filter((e) => dayOf(new Date(e.at)) === dayOf(new Date())).reduce((s, e) => s + e.amount, 0)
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
        <GoalBar goal={goal} unit="回" sound={sound} onToggleSound={() => setSound(!sound)} />
        <WeekBar days={spokenThisWeek([...sessions.flatMap(spokenDays), ...speakingDays()])} />
      </header>
      {celebrate && (
        <Confetti
          title="🎉 今日の目標達成！"
          lines={[{ text: `🔥 ${goal.streak}日連続` }, { text: `💰 今日 +${yen(todayEarned)}`, earned: true }]}
        />
      )}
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
