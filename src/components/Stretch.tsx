import { useEffect, useRef, useState } from 'react'
import { MODE_INFO, type Mode, type Topic, type Turn } from '../lib/conversation'
import { speak, stopSpeaking } from '../lib/speech'

/**
 * 🧘 ストレッチモード（声だけ）。
 * 質問を読み上げる → 声で答える → だまって数秒たったら次の質問。画面は見なくてよい。
 * 添削は裏で作っておき、翌朝ゆっくり読む。
 */

/** 話し終わったとみなす、だまっている時間 */
const SILENCE = 4500
/** 何も話さないとき、質問をもう一度読むまでの時間 */
const NUDGE = 25000

type Rec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

const Recognition = (): (new () => Rec) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}
export const canStretch = () => typeof window !== 'undefined' && !!Recognition()

const join = (...xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).join(' ')

interface Props {
  topic: Topic
  mode: Mode
  questions: string[]
  rate: number
  /** 全部答えた（または途中でやめて、1問以上答えていた） */
  onDone: (turns: Turn[]) => void
  onQuit: () => void
}

export function Stretch({ topic, mode, questions, rate, onDone, onQuit }: Props) {
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'asking' | 'listening' | 'ending'>('asking')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const answers = useRef<string[]>([])

  // 聞き取りの状態（読み上げや再起動をまたぐので ref で持つ）
  const rec = useRef<Rec | null>(null)
  const listening = useRef(false)
  const committed = useRef('') // 前の聞き取り（iPhone は途中で切れるので、つなげる）
  const session = useRef('') // 今の聞き取り
  const lastHeard = useRef(0)
  const startedAt = useRef(0)
  const nudged = useRef(false)

  const heard = () => join(committed.current, session.current)

  // 画面を消さない
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const get = () => nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {})
    void get()
    const again = () => document.visibilityState === 'visible' && void get()
    document.addEventListener('visibilitychange', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      void lock?.release().catch(() => {})
    }
  }, [])

  const stopListening = () => {
    listening.current = false
    try {
      rec.current?.stop()
    } catch {
      // もう止まっている
    }
  }

  const listen = () => {
    const R = Recognition()
    if (!R) {
      setError('この端末では、声の聞き取りが使えません。')
      return
    }
    committed.current = ''
    session.current = ''
    lastHeard.current = 0
    startedAt.current = Date.now()
    nudged.current = false
    setText('')
    listening.current = true
    setPhase('listening')
    const begin = () => {
      const r = new R()
      r.lang = 'en-GB'
      r.continuous = true
      r.interimResults = true
      r.onresult = (e) => {
        let s = ''
        for (let i = 0; i < e.results.length; i++) s += ' ' + e.results[i][0].transcript
        session.current = s.trim()
        lastHeard.current = Date.now()
        setText(heard())
      }
      r.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          listening.current = false
          setError('マイクが使えません。ブラウザの設定で、マイクを許可してください。')
        }
      }
      r.onend = () => {
        // iPhone は少し話さないと止まるので、続けて聞く
        committed.current = heard()
        session.current = ''
        if (listening.current) window.setTimeout(() => listening.current && begin(), 150)
      }
      rec.current = r
      try {
        r.start()
      } catch {
        // すぐ前のがまだ止まりきっていない → 少し待ってもう一度
        window.setTimeout(() => listening.current && begin(), 400)
      }
    }
    begin()
  }

  const ask = (i: number) => {
    setPhase('asking')
    setText('')
    speak(questions[i], { rate, onEnd: () => window.setTimeout(listen, 300) })
  }

  // 最初の質問
  useEffect(() => {
    const t = window.setTimeout(() => ask(0), 600)
    return () => {
      window.clearTimeout(t)
      stopListening()
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = (list: string[]) => {
    stopListening()
    setPhase('ending')
    const turns: Turn[] = questions.slice(0, list.length).map((q, i) => ({ question: q, answer: list[i] || '(no answer)' }))
    speak("Thanks, that's all for tonight. Sleep well!", { rate, onEnd: () => onDone(turns) })
    // 読み上げが終わらない端末のために
    window.setTimeout(() => onDone(turns), 6000)
  }

  const next = () => {
    if (phase !== 'listening' || !listening.current) return
    stopListening()
    const list = [...answers.current]
    list[index] = heard()
    answers.current = list
    // 次の質問を読み終わるまで、だまっている判定をしない（二重に進まないように）
    setPhase('asking')
    lastHeard.current = 0
    startedAt.current = Date.now()
    nudged.current = true
    if (index + 1 >= questions.length) return finish(list)
    setIndex(index + 1)
    window.setTimeout(() => ask(index + 1), 500)
  }

  // だまったら次へ。何も話さないときは、質問をもう一度読む
  useEffect(() => {
    if (phase !== 'listening') return
    const t = window.setInterval(() => {
      const now = Date.now()
      if (lastHeard.current && heard() && now - lastHeard.current > SILENCE) next()
      else if (!lastHeard.current && !nudged.current && now - startedAt.current > NUDGE) {
        nudged.current = true
        stopListening()
        speak(questions[index], { rate, onEnd: () => window.setTimeout(listen, 300) })
      }
    }, 500)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, index])

  const quit = () => {
    stopListening()
    stopSpeaking()
    const list = [...answers.current]
    if (phase === 'listening' && heard()) list[index] = heard()
    if (list.some(Boolean) && confirm('ここまでの答えを記録して、添削してもらいますか？')) onDone(questions.slice(0, list.length).map((q, i) => ({ question: q, answer: list[i] || '(no answer)' })))
    else onQuit()
  }

  const m = MODE_INFO[mode]
  return (
    <section className="stretch">
      <div className="talk-head">
        <span className="tag">
          🧘 {m.icon} {m.name}
        </span>
        <span className="muted small">
          {Math.min(index + 1, questions.length)} / {questions.length}問
        </span>
        <button className="link-btn small" onClick={quit}>
          やめる
        </button>
      </div>
      <p className="muted small talk-topic">{topic.title}</p>

      <div className={`stretch-state ${phase}`}>
        {phase === 'asking' && <p>🇬🇧 質問を読んでいます…</p>}
        {phase === 'listening' && <p>🎙 どうぞ、話してください</p>}
        {phase === 'ending' && <p>🌙 おつかれさまでした</p>}
      </div>
      {phase === 'listening' && <p className="stretch-heard">{text || '…'}</p>}
      {error && <p className="error small">⚠️ {error}</p>}

      {phase === 'listening' && (
        <button className="stretch-next" onClick={next}>
          話し終わった ▶
        </button>
      )}
      <p className="muted small">だまって数秒たつと、次の質問に進みます。画面は見なくて大丈夫です。添削は、終わってから裏で作っておきます（翌朝、練習タブで読めます）。</p>
    </section>
  )
}
