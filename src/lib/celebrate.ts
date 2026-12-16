// 今日の目標を達成したときの、振動と効果音（英作文ドリルの src/lib/habit.ts と同じ音）
// 音はすべてその場で合成する（音声ファイルは使わない）

const semitone = (f: number, n: number) => f * Math.pow(2, n / 12)

/** ベルのような音（基音＋倍音が、高い音ほど早く消える） */
function bell(ac: BaseAudioContext, out: AudioNode, freq: number, t: number, length = 1.6, volume = 0.14) {
  for (const [mult, amp] of [
    [1, 1],
    [2, 0.4],
    [3, 0.16],
    [4.2, 0.07],
  ]) {
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.frequency.value = freq * mult
    const end = t + length / Math.sqrt(mult)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume * amp, t + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(gain).connect(out)
    osc.start(t)
    osc.stop(end + 0.05)
  }
}

/** やわらかく伸びる音（和音の土台） */
function pad(ac: BaseAudioContext, out: AudioNode, freq: number, t: number, length: number, volume = 0.05) {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = 'triangle'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.12)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(out)
  osc.start(t)
  osc.stop(t + length + 0.05)
}

/** ホールのような響き（ノイズを減衰させた残響）。直接音と響きを混ぜた出力先を返す */
/** ホールのような響き（ノイズを減衰させた残響）。直接音と響きを混ぜた出力先を返す */
function hall(ac: BaseAudioContext, dest: AudioNode, wet = 0.32): AudioNode {
  const input = ac.createGain()
  const seconds = 2.2
  const impulse = ac.createBuffer(2, Math.floor(ac.sampleRate * seconds), ac.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.6)
  }
  const reverb = ac.createConvolver()
  reverb.buffer = impulse
  const wetGain = ac.createGain()
  wetGain.gain.value = wet
  input.connect(dest)
  input.connect(reverb).connect(wetGain).connect(dest)
  return input
}

/** 今日の目標達成のファンファーレ */
export function playGoal(ac: BaseAudioContext, dest: AudioNode, t0 = ac.currentTime) {
  const out = hall(ac, dest, 0.38)
  const root = 523.25
  // ソ・ド・ミ・ソ … ド！
  ;[-5, 0, 4, 7].forEach((n, i) => bell(ac, out, semitone(root, n), t0 + i * 0.12, 1.2, 0.12))
  const hit = t0 + 0.55
  pad(ac, out, semitone(root, -12), hit, 2.8, 0.08)
  ;[0, 4, 7, 12].forEach((n) => pad(ac, out, semitone(root, n), hit, 2.6, 0.04))
  ;[12, 16, 19, 24].forEach((n, i) => bell(ac, out, semitone(root, n), hit + i * 0.05, 2.0, 0.1))
  ;[28, 31, 36].forEach((n, i) => bell(ac, out, semitone(root, n), hit + 0.35 + i * 0.09, 1.2, 0.04))
}

let ctx: AudioContext | null = null
let master: GainNode | null = null
/** スマホのスピーカーでも聞こえやすいよう、全体の音量を少し上げる（最大でも割れない大きさ） */
const MASTER_VOLUME = 1.5

const audio = () => {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = MASTER_VOLUME
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}
const out = () => (audio(), master!)

const vibrate = (pattern: number | number[]) => navigator.vibrate?.(pattern)

/** 今日の目標達成 */
export function goalFeedback(sound: boolean) {
  vibrate([80, 60, 80, 60, 160])
  if (sound) playGoal(audio(), out())
}

// ── 今日の数と、続けた日数 ──────────────────

/** 端末の時刻での日付（YYYY-MM-DD） */
export function dayOf(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export interface Goal {
  today: number
  goal: number
  /** 目標を達成した日が何日続いているか（今日がまだなら昨日まで） */
  streak: number
  doneToday: boolean
}

/** やった時刻の一覧から、今日の数と続けた日数を出す */
export function goalOf(times: string[], goal: number, now = new Date()): Goal {
  const counts = new Map<string, number>()
  for (const t of times) {
    const d = dayOf(new Date(t))
    counts.set(d, (counts.get(d) ?? 0) + 1)
  }
  const reached = (d: Date) => (counts.get(dayOf(d)) ?? 0) >= goal
  const today = counts.get(dayOf(now)) ?? 0
  const doneToday = today >= goal
  let streak = 0
  const d = new Date(now)
  if (!doneToday) d.setDate(d.getDate() - 1)
  while (reached(d)) {
    streak++
    d.setDate(d.getDate() - 1)
  }
  return { today, goal, streak, doneToday }
}
