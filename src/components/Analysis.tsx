import { useState } from 'react'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { analyze, ANALYSIS, MIN_SESSIONS, type Analysis as Result } from '../lib/analysis'
import { MODE_INFO, MODES, type Session } from '../lib/conversation'

const time = (iso: string) => new Date(iso).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })

/** 分析タブ：答え方のくせ（Gemini）と、練習した種類 */
export function Analysis({ sessions }: { sessions: Session[] }) {
  const [result, setResult] = useLocalStorage<Result | null>(ANALYSIS, null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fresh = result ? sessions.filter((s) => (s.doneAt ?? s.at) > result.at).length : sessions.length

  const run = async () => {
    setBusy(true)
    setError('')
    try {
      setResult(await analyze(sessions))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const count = (k: string) => sessions.filter((s) => s.mode === k).length
  const max = Math.max(1, ...MODES.map(count))

  return (
    <section>
      <div className="sound">
        <h3 className="section-title">💬 答え方のくせ</h3>
        <p className="muted small">これまでの答えを Gemini に見てもらい、会議で伸ばせるところをまとめます。</p>
        {sessions.length < MIN_SESSIONS ? (
          <p className="muted small">あと {MIN_SESSIONS - sessions.length}回練習すると、分析できます。</p>
        ) : (
          <div className="actions">
            <button className="primary-btn" onClick={run} disabled={busy}>
              {busy ? '分析しています…' : result ? `分析し直す（新しい練習 ${fresh}回）` : '分析する'}
            </button>
          </div>
        )}
        {error && <p className="error small">⚠️ {error}</p>}
        {result && (
          <>
            <p className="muted small">
              {time(result.at)}に、{result.n}回分を分析
            </p>
            {result.summary && <p className="sound-summary">{result.summary}</p>}
            {result.good && <p className="small">👍 {result.good}</p>}
            <ol className="sound-list">
              {result.habits.map((h, i) => (
                <li key={i}>
                  <strong>{h.name}</strong>
                  <p className="small">{h.how}</p>
                  <ul className="sound-examples small">
                    {h.examples.map((e, j) => (
                      <li key={j}>
                        <span className="muted">🗣 {e.said}</span>
                        <br />✨ {e.better}
                      </li>
                    ))}
                  </ul>
                  {h.tip && <p className="sound-tip small">💡 {h.tip}</p>}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      <h3 className="section-title">🗂 練習した種類</h3>
      <div className="mode-stats">
        {MODES.map((k) => (
          <div key={k} className="mode-stat">
            <span>{MODE_INFO[k].icon}</span>
            <span className="small">{MODE_INFO[k].name}</span>
            <span className="small">{count(k)}回</span>
            <div className="bar">
              <div className="bar-fill" style={{ width: `${(count(k) / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
