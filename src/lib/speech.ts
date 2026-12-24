/** 読み上げ（イギリス英語）。端末に入っているイギリス英語の声を使う */

/** 端末のイギリス英語の声（質の良さそうなものを先に） */
export function britishVoices() {
  if (!('speechSynthesis' in window)) return []
  const voices = speechSynthesis.getVoices().filter((v) => /^en[-_]GB$/i.test(v.lang))
  const good = (v: SpeechSynthesisVoice) => /google|natural|enhanced|premium/i.test(v.name)
  return [...voices.filter(good), ...voices.filter((v) => !good(v))]
}

export interface SpeakOptions {
  rate?: number
  /** 何番目の声で読むか（声が複数あるとき、1 文ごとに替える） */
  voice?: number
  onEnd?: () => void
}

export function speak(text: string, { rate = 0.95, voice = 0, onEnd }: SpeakOptions = {}) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-GB'
  const voices = britishVoices()
  if (voices.length) u.voice = voices[voice % voices.length]
  u.rate = rate
  if (onEnd) u.onend = () => onEnd()
  speechSynthesis.speak(u)
}

export const stopSpeaking = () => {
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}

// 声の一覧はあとから読み込まれる端末があるので、先に読み込んでおく
if (typeof window !== 'undefined' && 'speechSynthesis' in window) speechSynthesis.getVoices()

/** 日本語で読み上げる（🤫 だまってモードの言い回しの説明） */
export function speakJa(text: string, onEnd?: () => void) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  const ja = speechSynthesis.getVoices().find((v) => /^ja[-_]JP$/i.test(v.lang))
  if (ja) u.voice = ja
  if (onEnd) u.onend = () => onEnd()
  speechSynthesis.speak(u)
}
