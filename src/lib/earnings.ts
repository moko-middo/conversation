import { MODE_INFO, type Session } from './conversation'

/**
 * かせいだ記録。お財布アプリ（moko-middo/wallet）が speaking-data の conversation.json から読んで合計する。
 * 形はほかのアプリと同じ：{ id, at, label, amount, detail: [{ label, amount }] }
 * 終わった回の記録から作り直すので、どの端末でも同じになる。
 */
export const EARNINGS = 'conversation.earnings'

/** 1回（5問）答えきる。スピーキング練習の1題（100円）より少し安く */
export const PRICE = { session: 80, silent: 40 }
/** 🤫 だまってモードは、声を出す回より少なめ */
export const priceOf = (s: Session) => (s.silent ? PRICE.silent : PRICE.session)

export type Line = { label: string; amount: number }
export type Earning = { id: string; at: string; label: string; amount: number; detail: Line[] }

export function earningLedger(sessions: Session[]): Earning[] {
  return sessions
    .filter((s) => s.doneAt)
    .map((s) => {
      const m = MODE_INFO[s.mode]
      const amount = priceOf(s)
      const detail = [{ label: `${m?.icon ?? '💬'} ${m?.name ?? s.mode}`, amount }]
      return { id: `session:${s.id}`, at: s.doneAt!, label: s.silent ? '🤫 英会話を1回（だまって）' : '💬 英会話を1回', amount, detail }
    })
    .sort((a, b) => a.at.localeCompare(b.at))
}

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

/** その端末の時刻での日付（YYYY-MM-DD） */
export function localDate(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
