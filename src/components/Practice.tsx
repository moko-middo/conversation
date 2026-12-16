import { useEffect, useMemo, useState } from 'react'
import { STORAGE_SYNCED, useLocalStorage } from '../hooks/useLocalStorage'
import { MODE_INFO, MODES, newId, wordCount, type Turn, prefetchFirst, takeFirst, topicKey, QUESTIONS, reply, type Mode, type Session, type Topic } from '../lib/conversation'
import { markChanges } from '../lib/diff'
import { PRICE, yen } from '../lib/earnings'
import { loadScripts } from '../lib/scripts'
import { speak, stopSpeaking } from '../lib/speech'
import { scheduleSync, SYNC_CHANGED } from '../lib/sync'

/** 練習中の回（この端末だけ。5問答え終わったら記録に入る） */
type Current = Session & { next?: string }

const RATES = [0.8, 0.9, 1, 1.1]

export function Practice({ sessions, setSessions }: { sessions: Session[]; setSessions: (s: Session[]) => void }) {
  const [current, setCurrent] = useLocalStorage<Current | null>('conversation.current', null)
  const [rate, setRate] = useLocalStorage<number>('conversation.rate', 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState('')

  const say = (text: string, r = rate) => speak(text, { rate: r })
  useEffect(() => () => stopSpeaking(), [])

  const start = async (topic: Topic, mode: Mode) => {
    setBusy(true)
    setError('')
    try {
      const q = await takeFirst(topic, mode)
      setCurrent({ id: newId(), at: new Date().toISOString(), mode, topic, turns: [{ question: q }] })
      setAnswer('')
      say(q)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    if (!current || !answer.trim()) return
    const turns = [...current.turns]
    turns[turns.length - 1] = { ...turns[turns.length - 1], answer: answer.trim() }
    setBusy(true)
    setError('')
    try {
      const r = await reply(current.topic, current.mode, turns)
      turns[turns.length - 1] = { ...turns[turns.length - 1], revised: r.revised, tip: r.tip, ideas: r.ideas }
      if (turns.length >= QUESTIONS) {
        const done: Session = { id: current.id, at: current.at, doneAt: new Date().toISOString(), mode: current.mode, topic: current.topic, turns, summary: r.summary }
        setSessions([...sessions, done])
        setCurrent({ ...done })
        scheduleSync()
      } else {
        setCurrent({ ...current, turns, next: r.next })
      }
      setAnswer('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const goNext = () => {
    if (!current?.next) return
    const q = current.next
    setCurrent({ ...current, turns: [...current.turns, { question: q }], next: undefined })
    say(q)
  }

  const quit = () => {
    if (current?.doneAt || confirm('この回をやめますか？（記録には残りません）')) {
      stopSpeaking()
      setCurrent(null)
      setError('')
    }
  }

  if (!current) return <Setup busy={busy} error={error} onStart={start} />

  const m = MODE_INFO[current.mode]
  const turn = current.turns[current.turns.length - 1]
  const n = current.turns.length

  // 5問終わった
  if (current.doneAt) {
    return (
      <section className="talk">
        <div className="talk-done">
          <p className="talk-done-title">🎉 {QUESTIONS}問、答えきりました</p>
          <p className="earned">💰 +{yen(PRICE.session)}</p>
          {current.summary && <p className="talk-summary">{current.summary}</p>}
        </div>
        <ol className="talk-log">
          {current.turns.map((t, i) => (
            <TurnView key={i} turn={t} n={i + 1} onPlay={() => say(t.question)} />
          ))}
        </ol>
        <div className="actions">
          <button className="primary-btn" onClick={quit}>
            もう1回する
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="talk">
      <div className="talk-head">
        <span className="tag">
          {m.icon} {m.name}
        </span>
        <span className="muted small">
          {n} / {QUESTIONS}問
        </span>
        <button className="link-btn small" onClick={quit}>
          やめる
        </button>
      </div>
      <p className="muted small talk-topic">{current.topic.title}</p>

      {current.turns.slice(0, -1).length > 0 && (
        <details className="talk-prev">
          <summary className="small muted">これまでのやりとり</summary>
          <ol className="talk-log">
            {current.turns.slice(0, -1).map((t, i) => (
              <TurnView key={i} turn={t} n={i + 1} onPlay={() => say(t.question)} />
            ))}
          </ol>
        </details>
      )}

      {turn.answer === undefined ? (
        <>
          <div className="talk-q">
            <p className="talk-q-label">🇬🇧 同僚からの質問 {n}</p>
            <div className="listen-controls">
              <button className="primary-btn" onClick={() => say(turn.question)}>
                ▶ もう一度聞く
              </button>
              <button className="sub-btn" onClick={() => say(turn.question, Math.round(rate * 0.75 * 100) / 100)}>
                🐢 ゆっくり
              </button>
              <div className="listen-rates" aria-label="読む速さ">
                {RATES.map((r) => (
                  <button key={r} className={rate === r ? 'active' : ''} onClick={() => setRate(r)}>
                    ×{r}
                  </button>
                ))}
              </div>
            </div>
            <p className="muted small">質問の文字は、答えたあとに見られます。</p>
          </div>
          <textarea
            className="talk-answer"
            rows={5}
            placeholder="キーボードのマイクで、話して答える（英語で）"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={busy}
            lang="en"
            autoCapitalize="sentences"
          />
          {error && <p className="error small">⚠️ {error}</p>}
          <div className="actions">
            <button className="primary-btn" onClick={send} disabled={busy || !answer.trim()}>
              {busy ? '考えています…' : '答える'}
            </button>
          </div>
        </>
      ) : (
        <>
          <ol className="talk-log" start={n}>
            <TurnView turn={turn} n={n} onPlay={() => say(turn.question)} />
          </ol>
          <div className="actions">
            <button className="primary-btn" onClick={goNext}>
              次の質問へ ▶
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function TurnView({ turn, n, onPlay }: { turn: Turn; n: number; onPlay: () => void }) {
  const fixed = turn.answer && turn.revised ? markChanges(turn.answer, turn.revised) : []
  return (
    <li className="turn">
      <p className="turn-q">
        <button className="icon-btn" onClick={onPlay} aria-label="もう一度聞く">
          🔊
        </button>
        <span>
          <span className="muted small">Q{n} </span>
          {turn.question}
        </span>
      </p>
      {turn.answer !== undefined && (
        <div className="turn-a">
          <p className="turn-label small">
            🗣 あなたの答え <span className="turn-words">{wordCount(turn.answer)}語</span>
          </p>
          <p>{turn.answer}</p>
        </div>
      )}
      {turn.tip && <p className="turn-tip">💡 {turn.tip}</p>}
      {fixed.length > 0 && (
        <div className="turn-fixed">
          <p className="turn-label small">
            ✏️ 直すと（<mark>色のついた語</mark>が直したところ）
            <button className="icon-btn" onClick={() => speak(turn.revised!)} aria-label="読み上げる">
              🔊
            </button>
          </p>
          <p className="turn-en">
            {fixed.map((p, i) => (
              <span key={i}>{p.changed ? <mark>{p.text}</mark> : p.text} </span>
            ))}
          </p>
        </div>
      )}
      {turn.ideas && turn.ideas.length > 0 && (
        <div className="turn-ideas">
          <p className="turn-label small">➕ こう広げてみたら</p>
          {turn.ideas.map((x, i) => (
            <div key={i} className="turn-idea">
              {x.ja && <p className="small">{x.ja}</p>}
              <p className="turn-en">
                <button className="icon-btn" onClick={() => speak(x.en)} aria-label="読み上げる">
                  🔊
                </button>
                {x.en}
              </p>
            </div>
          ))}
        </div>
      )}
      {turn.better && (
        <p className="turn-better">
          <button className="icon-btn" onClick={() => speak(turn.better!)} aria-label="読み上げる">
            🔊
          </button>
          <span>✨ {turn.better}</span>
        </p>
      )}
    </li>
  )
}

/** 題と練習の種類をえらぶ */
function Setup({ busy, error, onStart }: { busy: boolean; error: string; onStart: (t: Topic, m: Mode) => void }) {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const reload = () => setVersion((v) => v + 1)
    window.addEventListener(STORAGE_SYNCED, reload)
    window.addEventListener(SYNC_CHANGED, reload)
    return () => {
      window.removeEventListener(STORAGE_SYNCED, reload)
      window.removeEventListener(SYNC_CHANGED, reload)
    }
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scripts = useMemo(loadScripts, [version])
  const [pick, setPick] = useState<string>('') // speechId か 'free'
  const [free, setFree] = useState('')
  const [mode, setMode] = useLocalStorage<Mode>('conversation.mode', 'detail')
  const [showAll, setShowAll] = useState(false)

  const chosen = pick || (scripts[0]?.speechId ?? 'free')
  const topic: Topic | null =
    chosen === 'free'
      ? free.trim()
        ? { title: free.trim() }
        : null
      : (() => {
          const s = scripts.find((x) => x.speechId === chosen)
          return s ? { speechId: s.speechId, title: s.title, script: s.script } : null
        })()
  const shown = showAll ? scripts : scripts.slice(0, 5)

  // えらんだテーマの最初の質問を、裏で先に考えておいてもらう（自由なテーマは、書き終わるのを少し待ってから）
  const key = topic ? topicKey(topic) : ''
  useEffect(() => {
    if (!topic) return
    const t = window.setTimeout(() => void prefetchFirst(topic), topic.speechId ? 300 : 1500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <section className="setup">
      <h3 className="section-title">① 話すテーマ</h3>
      <div className="pick-list">
        {shown.map((s) => (
          <label key={s.speechId} className={`pick${chosen === s.speechId ? ' active' : ''}`}>
            <input type="radio" name="topic" checked={chosen === s.speechId} onChange={() => setPick(s.speechId)} />
            <span>🎤 {s.title}</span>
          </label>
        ))}
        {!showAll && scripts.length > 5 && (
          <button className="link-btn small" onClick={() => setShowAll(true)}>
            ほかのスクリプトも見る（全 {scripts.length} 題）
          </button>
        )}
        <label className={`pick${chosen === 'free' ? ' active' : ''}`}>
          <input type="radio" name="topic" checked={chosen === 'free'} onChange={() => setPick('free')} />
          <span>✏️ 自由なテーマ</span>
        </label>
        {chosen === 'free' && (
          <input
            className="free-topic"
            placeholder="例：週末にしたこと／今のプロジェクトの進み具合"
            value={free}
            onChange={(e) => setFree(e.target.value)}
          />
        )}
      </div>
      {scripts.length === 0 && (
        <p className="muted small">スピーキング練習で完成させたスクリプトが、ここに出ます（設定タブで同期すると、ほかの端末の分も出ます）。</p>
      )}

      <h3 className="section-title">② 練習の種類</h3>
      <div className="modes">
        {MODES.map((k) => (
          <button key={k} className={`mode${mode === k ? ' active' : ''}`} onClick={() => setMode(k)}>
            <span className="mode-name">
              {MODE_INFO[k].icon} {MODE_INFO[k].name}
            </span>
            <span className="muted small">{MODE_INFO[k].desc}</span>
          </button>
        ))}
      </div>

      {error && <p className="error small">⚠️ {error}</p>}
      <div className="actions">
        <button className="primary-btn" disabled={!topic || busy} onClick={() => topic && onStart(topic, mode)}>
          {busy ? '同僚が質問を考えています…' : `はじめる（${QUESTIONS}問）`}
        </button>
      </div>
      <p className="muted small">
        イギリス人の同僚が、声で質問します（文字は答えたあとに出ます）。キーボードのマイクで話して答えてください。1回 {QUESTIONS}問答えきると +{yen(PRICE.session)}。
      </p>
    </section>
  )
}
