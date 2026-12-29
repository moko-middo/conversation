import { MODE_INFO, QUESTIONS, type Session, type Turn } from './conversation'

/**
 * かせいだ記録。お財布アプリ（moko-middo/wallet）が speaking-data の conversation.json から読んで合計する。
 * 形はほかのアプリと同じ：{ id, at, label, amount, detail: [{ label, amount }] }
 * spoke は声で答えた日（お財布アプリが「週に3日話した」ボーナスを数えるのに使う）
 * 練習した回の記録から作り直すので、どの端末でも同じになる。
 */
export const EARNINGS = 'conversation.earnings'

/** 2026-12-30 に上げた（話す練習がいちばんかせげるように）。1問ごとに入り、とちゅうでやめても残る */
export const PRICE = {
  voice: 60, // 声で1問答える
  silent: 20, // 声に出せず、頭の中で1問答える
  finish: 200, // 5問やりきる
  finishSilent: 50, // 5問とも声なしでやりきる
}

export type Line = { label: string; amount: number }
export type Earning = { id: string; at: string; label: string; amount: number; detail: Line[]; spoke?: string[] }

/** 声で答えた問題（ストレッチモードで何も聞き取れなかった問題は数えない） */
const spoken = (t: Turn) => !!t.answer && t.answer !== '(no answer)'

/** その回でかせいだお金の内わけ */
export function linesOf(s: Session): Line[] {
  const voice = s.turns.filter(spoken).length
  const silent = s.turns.filter((t) => t.skipped).length
  const lines: Line[] = []
  if (voice) lines.push({ label: `声で${voice}問`, amount: voice * PRICE.voice })
  if (silent) lines.push({ label: `🤫 声なしで${silent}問`, amount: silent * PRICE.silent })
  if (s.doneAt && voice + silent >= QUESTIONS)
    lines.push({ label: `${QUESTIONS}問やりきった`, amount: voice ? PRICE.finish : PRICE.finishSilent })
  return lines
}
export const priceOf = (s: Session) => linesOf(s).reduce((sum, l) => sum + l.amount, 0)

/** 声で答えた日 */
export const spokenDays = (s: Session): string[] => [
  ...new Set(s.turns.filter(spoken).map((t) => t.day ?? localDate(new Date(s.doneAt ?? s.at)))),
]

export function earningLedger(sessions: Session[]): Earning[] {
  return sessions
    .map((s) => {
      const detail = linesOf(s)
      const answered = s.turns.filter((t) => t.answer !== undefined || t.skipped).length
      const spoke = spokenDays(s)
      const name = `${MODE_INFO[s.mode]?.name ?? s.mode}・${answered}問`
      return {
        id: `session:${s.id}`,
        at: s.doneAt ?? s.at,
        label: spoke.length ? `💬 英会話（${name}）` : `🤫 英会話（声なし・${name}）`,
        amount: detail.reduce((sum, l) => sum + l.amount, 0),
        detail,
        ...(spoke.length ? { spoke } : {}),
      }
    })
    .filter((e) => e.amount > 0)
    .sort((a, b) => a.at.localeCompare(b.at))
}

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

/** その端末の時刻での日付（YYYY-MM-DD） */
export function localDate(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
