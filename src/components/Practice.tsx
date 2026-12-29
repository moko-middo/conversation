import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { STORAGE_SYNCED, useLocalStorage } from '../hooks/useLocalStorage'
import { feedback, modelAnswers, MODE_INFO, MODES, newId, prefetchPlans, QUESTIONS, takePlan, topicKey, wordCount, type Mode, type Session, type Topic, type Turn } from '../lib/conversation'
import { markChanges } from '../lib/diff'
import { localDate, PRICE, priceOf, yen } from '../lib/earnings'
import { loadScripts } from '../lib/scripts'
import { speak, stopSpeaking } from '../lib/speech'
import { canStretch, Stretch } from './Stretch'
import { scheduleSync, SYNC_CHANGED } from '../lib/sync'

/** 練習中の回（この端末だけ。5問答え終わったら記録に入る）。plan はまだ聞いていない質問 */
type Current = Session & { plan?: string[] }

const RATES = [0.8, 0.9, 1, 1.1]
/** 🧘 ストレッチモードの質問の数 */
const STRETCH_QUESTIONS = 3

/** 添削を頼んでいる答え（回の ID:何問目） */
const checking = new Set<string>()

export function Practice({ sessions, setSessions }: { sessions: Session[]; setSessions: Dispatch<SetStateAction<Session[]>> }) {
  const [current, setCurrent] = useLocalStorage<Current | null>('conversation.current', null)
  const [rate, setRate] = useLocalStorage<number>('conversation.rate', 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState('')

  const [stretch, setStretch] = useState<{ id: string; at: string; topic: Topic; mode: Mode; questions: string[] } | null>(null)

  const say = (text: string, r = rate) => speak(text, { rate: r })
  useEffect(() => () => stopSpeaking(), [])

  const start = async (topic: Topic, mode: Mode) => {
    setBusy(true)
    setError('')
    try {
      const [q, ...plan] = await takePlan(topic, mode)
      setCurrent({ id: newId(), at: new Date().toISOString(), mode, topic, turns: [{ question: q }], plan })
      setAnswer('')
      say(q)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  /** 🧘 ストレッチモード: テーマと種類はアプリが決める（種類は前の回の次。テーマは新しいスクリプトから順に） */
  const startStretch = async () => {
    const scripts = loadScripts().slice(0, 5)
    const auto = sessions.filter((s) => s.stretch || s.silent)
    const last = auto[auto.length - 1]
    const mode = MODES[(MODES.indexOf(last?.mode ?? MODES[MODES.length - 1]) + 1) % MODES.length]
    const pick = scripts.length ? scripts[auto.length % scripts.length] : null
    const topic: Topic = pick ? { speechId: pick.speechId, title: pick.title, script: pick.script } : { title: 'Your day today' }
    setBusy(true)
    setError('')
    try {
      const questions = (await takePlan(topic, mode)).slice(0, STRETCH_QUESTIONS)
      const base = { id: newId(), at: new Date().toISOString(), topic, mode, questions }
      setStretch(base)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const finishStretch = (turns: Turn[]) => {
    if (!stretch) return
    const done: Session = { id: stretch.id, at: stretch.at, doneAt: new Date().toISOString(), mode: stretch.mode, topic: stretch.topic, turns, count: turns.length, stretch: true }
    setStretch(null)
    setSessions((list) => (list.some((s) => s.id === done.id) ? list : [...list, done]))
    scheduleSync()
    // 開いたときに、添削とまとめが見えるように
    setCurrent(done)
    turns.forEach((_, i) => check(done, i + 1))
  }

  /** 回の n 問目に、届いた添削を書きこむ（練習中の回にも、記録に入った回にも） */
  const patch = (id: string, n: number, change: Partial<Turn>, summary?: string) => {
    const apply = <T extends Session>(s: T): T => ({
      ...s,
      turns: s.turns.map((t, i) => (i === n - 1 ? { ...t, ...change } : t)),
      ...(summary ? { summary } : {}),
    })
    setCurrent((c) => (c && c.id === id ? apply(c) : c))
    setSessions((list) => {
      if (!list.some((s) => s.id === id)) return list
      scheduleSync()
      return list.map((s) => (s.id === id ? apply(s) : s))
    })
  }

  /** 添削を裏で頼む。待たずに次の質問へ進める */
  const check = (s: Session, n: number) => {
    const key = `${s.id}:${n}`
    if (checking.has(key)) return
    checking.add(key)
    patch(s.id, n, { failed: false })
    feedback(s.topic, s.mode, s.turns, n, s.count ?? QUESTIONS)
      .then((r) => patch(s.id, n, { revised: r.revised, tip: r.tip, ideas: r.ideas, failed: false }, r.summary))
      .catch(() => patch(s.id, n, { failed: true }))
      .finally(() => checking.delete(key))
  }

  /** 声に出せなかった問題のお手本を、裏で作る */
  const makeModel = (s: Session, n: number) => {
    const key = `${s.id}:${n}`
    if (checking.has(key)) return
    checking.add(key)
    patch(s.id, n, { failed: false })
    modelAnswers(s.topic, s.mode, [s.turns[n - 1].question])
      .then(([m]) => patch(s.id, n, { model: m.model, phrase: m.phrase, failed: false }))
      .catch(() => patch(s.id, n, { failed: true }))
      .finally(() => checking.delete(key))
  }

  /** skip: 声に出せないので、頭の中で答えて次へ（添削はなく、あとでお手本を見る） */
  const send = (skip = false) => {
    if (!current || (!skip && !answer.trim())) return
    const turns = [...current.turns]
    const n = turns.length
    const day = localDate(new Date())
    turns[n - 1] = skip ? { ...turns[n - 1], skipped: true, day } : { ...turns[n - 1], answer: answer.trim(), day }
    let next: Current = { ...current, turns }
    if (n >= QUESTIONS) {
      const silent = turns.every((t) => t.skipped)
      const done: Session = { id: current.id, at: current.at, doneAt: new Date().toISOString(), mode: current.mode, topic: current.topic, turns, ...(silent ? { silent } : {}) }
      next = { ...done }
    }
    // 答えるたびに記録する（とちゅうでやめても、答えた分の記録とお金が残る）
    const { plan: _plan, ...record } = next
    setSessions((list) => (list.some((s) => s.id === record.id) ? list.map((s) => (s.id === record.id ? record : s)) : [...list, record]))
    scheduleSync()
    setCurrent(next)
    setAnswer('')
    if (skip) makeModel(next, n)
    else check(next, n)
    // 添削は 5 問終わってからまとめて見る。答えたらすぐ次の質問へ
    if (n < QUESTIONS) void goNext(next)
  }

  const goNext = async (current: Current | null) => {
    if (!current) return
    let rest = current.plan ?? []
    // 前の版で始めた回など、残りの質問が用意されていないときは、ここで作る
    if (rest.length === 0) {
      const old = (current as Current & { next?: string }).next
      if (old) rest = [old]
      else {
        setBusy(true)
        setError('')
        try {
          rest = (await takePlan(current.topic, current.mode)).slice(current.turns.length)
        } catch (e) {
          setError((e as Error).message)
          return
        } finally {
          setBusy(false)
        }
      }
    }
    const [q, ...plan] = rest
    if (!q) return
    setCurrent({ ...current, turns: [...current.turns, { question: q }], plan })
    say(q)
  }

  const quit = () => {
    if (!current) return
    const answered = current.turns.filter((t) => t.answer !== undefined || t.skipped)
    if (current.doneAt || current.stopped || answered.length === 0) {
      stopSpeaking()
      setCurrent(null)
      setError('')
      return
    }
    if (!confirm(`この回をやめますか？（答えた${answered.length}問の記録とお金は残ります）`)) return
    stopSpeaking()
    setError('')
    setAnswer('')
    // 答えた分の添削を見せる
    const { plan: _plan, ...rest } = current
    const stopped: Session = { ...rest, turns: answered, stopped: true }
    setCurrent(stopped)
    setSessions((list) => list.map((s) => (s.id === stopped.id ? stopped : s)))
    scheduleSync()
  }

  if (stretch)
    return <Stretch {...stretch} rate={rate} onDone={finishStretch} onQuit={() => setStretch(null)} />
  if (!current) return <Setup busy={busy} error={error} onStart={start} onStretch={() => void startStretch()} />

  const m = MODE_INFO[current.mode]
  const turn = current.turns[current.turns.length - 1]
  const n = current.turns.length
  const view = (t: Turn, i: number) => (
    <TurnView key={i} turn={t} n={i + 1} onPlay={() => say(t.question)} checking={checking.has(`${current.id}:${i + 1}`)} onRetry={() => (t.skipped ? makeModel(current, i + 1) : check(current, i + 1))} />
  )
  const saved = sessions.find((s) => s.id === current.id)

  // 5問終わった（または、とちゅうでやめた）
  if (current.doneAt || current.stopped) {
    const summary = current.summary ?? saved?.summary
    return (
      <section className="talk">
        <div className="talk-done">
          <p className="talk-done-title">
            🎉 {current.turns.length}問、{current.stopped ? '答えました' : '答えきりました'}{current.stretch ? '（🧘 ストレッチ）' : ''}
          </p>
          <p className="earned">💰 +{yen(priceOf(current))}</p>
          {/* まとめは、最後の問題を声で答えたときだけ */}
          {current.stopped || current.turns[current.turns.length - 1]?.skipped ? null : summary ? <p className="talk-summary">{summary}</p> : <p className="muted small">まとめを書いてもらっています…</p>}
        </div>
        <ol className="talk-log">{current.turns.map(view)}</ol>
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
        {priceOf(current) > 0 && <span className="small">💰 +{yen(priceOf(current))}</span>}
        <button className="link-btn small" onClick={quit}>
          やめる
        </button>
      </div>
      <p className="muted small talk-topic">{current.topic.title}</p>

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
            lang="en"
            autoCapitalize="sentences"
          />
          <div className="actions">
            <button className="sub-btn" onClick={() => send(true)}>
              🤫 声に出せない → 次へ
            </button>
            <button className="primary-btn" onClick={() => send()} disabled={!answer.trim()}>
              答える
            </button>
          </div>
        </>
      ) : (
        <>
          {error && <p className="error small">⚠️ {error}</p>}
          <div className="actions">
            <button className="primary-btn" onClick={() => void goNext(current)} disabled={busy}>
              {busy ? '質問を用意しています…' : '次の質問へ ▶'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function TurnView({ turn, n, onPlay, checking, onRetry }: { turn: Turn; n: number; onPlay: () => void; checking: boolean; onRetry: () => void }) {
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
      {turn.skipped && <p className="muted small">🤫 頭の中で答えました</p>}
      {turn.skipped && !turn.model && (
        checking ? (
          <p className="muted small">🎧 お手本を作っています…</p>
        ) : (
          <p className="small">
            {turn.failed ? '⚠️ お手本をもらえませんでした。' : ''}
            <button className="link-btn small" onClick={onRetry}>
              お手本をたのむ
            </button>
          </p>
        )
      )}
      {turn.answer !== undefined && !turn.tip && !turn.revised && !turn.better && (
        checking ? (
          <p className="muted small">✏️ 添削しています…</p>
        ) : (
          <p className="small">
            {turn.failed ? '⚠️ 添削をもらえませんでした。' : ''}
            <button className="link-btn small" onClick={onRetry}>
              添削をたのむ
            </button>
          </p>
        )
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
      {turn.model && (
        <div className="turn-fixed">
          <p className="turn-label small">
            🎧 お手本
            <button className="icon-btn" onClick={() => speak(turn.model!)} aria-label="読み上げる">
              🔊
            </button>
          </p>
          <p className="turn-en">{turn.model}</p>
        </div>
      )}
      {turn.phrase?.en && (
        <div className="turn-ideas">
          <p className="turn-label small">📌 使えそうな言い回し</p>
          <p className="turn-en">
            <button className="icon-btn" onClick={() => speak(turn.phrase!.en)} aria-label="読み上げる">
              🔊
            </button>
            {turn.phrase.en}
          </p>
          {turn.phrase.ja && <p className="small">{turn.phrase.ja}</p>}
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
function Setup({ busy, error, onStart, onStretch }: { busy: boolean; error: string; onStart: (t: Topic, m: Mode) => void; onStretch: () => void }) {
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
    const t = window.setTimeout(() => void prefetchPlans(topic), topic.speechId ? 300 : 1500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <section className="setup">
      {canStretch() && (
        <div className="stretch-start">
          <button className="sub-btn stretch-voice" disabled={busy} onClick={onStretch}>
            🧘 ストレッチしながら（声で答える・{STRETCH_QUESTIONS}問・テーマおまかせ）
          </button>
        </div>
      )}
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
        イギリス人の同僚が、声で質問します（文字は答えたあとに出ます）。キーボードのマイクで話して答えてください。声で1問答えるごとに +{yen(PRICE.voice)}、{QUESTIONS}問やりきるとさらに +{yen(PRICE.finish)}（とちゅうでやめても、答えた分はもらえます）。声に出せないときは「🤫 声に出せない → 次へ」で、頭の中で答えて進めます（その問題は添削のかわりに、最後にお手本が出ます。1問 +{yen(PRICE.silent)}、{QUESTIONS}問ともならやりきって +{yen(PRICE.finishSilent)}）。
      </p>
    </section>
  )
}
