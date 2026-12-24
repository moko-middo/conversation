import { useEffect, useRef, useState } from 'react'
import { useWakeLock } from '../hooks/useWakeLock'
import { MODE_INFO, type Mode, type Model, type Topic, type Turn } from '../lib/conversation'
import { speak, speakJa, stopSpeaking } from '../lib/speech'

/**
 * 🤫 だまってモード。声を出さずにできる。
 * 質問を読み上げる → 頭の中で答える（45 秒。タップで早送り）→ お手本を 2 回聞く → 使えそうな言い回しを 1 つ。
 * 自分の答えは残らないので、添削はない。
 */

const THINK = 45
type Phase = 'question' | 'think' | 'model' | 'phrase' | 'end'

interface Props {
  topic: Topic
  mode: Mode
  questions: string[]
  models: Model[]
  rate: number
  onDone: (turns: Turn[]) => void
  onQuit: () => void
}

export function Silent({ topic, mode, questions, models, rate, onDone, onQuit }: Props) {
  useWakeLock()
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('question')
  const [left, setLeft] = useState(THINK)
  const timers = useRef<number[]>([])
  const alive = useRef(true)

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(() => alive.current && fn(), ms))
  }
  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }

  const turnsUpTo = (n: number): Turn[] => questions.slice(0, n).map((q, i) => ({ question: q, model: models[i].model, phrase: models[i].phrase }))

  const ask = (i: number) => {
    clear()
    setIndex(i)
    setPhase('question')
    speak(questions[i], { rate, onEnd: () => later(() => think(i), 300) })
  }

  const think = (i: number) => {
    setPhase('think')
    setLeft(THINK)
    for (let s = 1; s <= THINK; s++) later(() => setLeft(THINK - s), s * 1000)
    later(() => model(i), THINK * 1000)
  }

  const model = (i: number) => {
    clear()
    setPhase('model')
    const m = models[i].model
    speak(m, { rate, onEnd: () => later(() => speak(m, { rate, onEnd: () => later(() => phrase(i), 1200) }), 1500) })
  }

  const phrase = (i: number) => {
    setPhase('phrase')
    const p = models[i].phrase
    const nextStep = () => later(() => (i + 1 < questions.length ? ask(i + 1) : end()), 1500)
    if (!p.en) return nextStep()
    speak(p.en, { rate, onEnd: () => later(() => (p.ja ? speakJa(p.ja, () => later(() => speak(p.en, { rate, onEnd: nextStep }), 500)) : nextStep()), 400) })
  }

  const end = () => {
    setPhase('end')
    const turns = turnsUpTo(questions.length)
    speak("That's all for tonight. Sleep well!", { rate, onEnd: () => onDone(turns) })
    later(() => onDone(turns), 6000)
  }

  useEffect(() => {
    later(() => ask(0), 600)
    return () => {
      alive.current = false
      clear()
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 考えている間に画面のどこかをタップしたら、早送りしてお手本へ
  useEffect(() => {
    if (phase !== 'think') return
    const tap = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button')) return
      model(index)
    }
    window.addEventListener('pointerup', tap)
    return () => window.removeEventListener('pointerup', tap)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, index])

  const quit = () => {
    alive.current = false
    clear()
    stopSpeaking()
    // お手本まで聞いた問題があれば、記録に残す
    const heard = phase === 'phrase' || phase === 'end' ? index + 1 : index
    if (heard > 0 && confirm(`ここまでの ${heard}問を記録しますか？`)) onDone(turnsUpTo(heard))
    else onQuit()
  }

  const m = MODE_INFO[mode]
  return (
    <section className="stretch silent">
      <div className="talk-head">
        <span className="tag">
          🤫 {m.icon} {m.name}
        </span>
        <span className="muted small">
          {index + 1} / {questions.length}問
        </span>
        <button className="link-btn small" onClick={quit}>
          やめる
        </button>
      </div>
      <p className="muted small talk-topic">{topic.title}</p>

      <div className={`stretch-state ${phase}`}>
        {phase === 'question' && <p>🇬🇧 質問を読んでいます…</p>}
        {phase === 'think' && (
          <>
            <p>💭 頭の中で、英語で答えてみましょう</p>
            <p className="silent-left">{left}</p>
            <p className="muted small">答え終わったら、画面のどこかをタップ</p>
          </>
        )}
        {phase === 'model' && <p>🎧 お手本を聞きましょう（2回）</p>}
        {phase === 'phrase' && <p>📌 使えそうな言い回し</p>}
        {phase === 'end' && <p>🌙 おつかれさまでした</p>}
      </div>
      {phase === 'phrase' && models[index].phrase.en && (
        <div className="silent-phrase">
          <p className="turn-en">{models[index].phrase.en}</p>
          <p className="small">{models[index].phrase.ja}</p>
        </div>
      )}
      <p className="muted small">声は出さなくて大丈夫です。画面も見なくて大丈夫。自分の答えは残らないので添削はありませんが、お手本と言い回しは、あとで練習タブで読み返せます。</p>
    </section>
  )
}
