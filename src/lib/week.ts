/**
 * 今週（月〜日）、声に出して話した日。3日で、お財布に WEEK_BONUS 円が入る。
 * 数えるのは、英会話で声で1問以上答えた日と、スピーキングを声で1題完成させた日。
 * お金はお財布アプリが付ける（wallet の src/lib/week.ts）。ここは、あと何日かを見せるだけ。
 * 2つのアプリは同じサイトにあるので、この端末にあるもう片方の記録もそのまま読める。
 */
export const WEEK_DAYS = 3
export const WEEK_BONUS = 1000

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** その週の月曜日（YYYY-MM-DD） */
export function mondayOf(date: string) {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return localDate(d)
}

/** 今週、声に出して話した日数 */
export function spokenThisWeek(days: string[], now = new Date()): number {
  const week = mondayOf(localDate(now))
  return new Set(days.filter((d) => mondayOf(d) === week)).size
}

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

type Speech = { createdAt: string; silent?: boolean }

/** スピーキング練習を、声で完成させた日 */
export function speakingDays(): string[] {
  const own = read('speaking.speeches')
  const synced = (read('conversation.speaking') as { speeches?: unknown } | null)?.speeches
  return [own, synced]
    .flatMap((v) => (Array.isArray(v) ? (v as Speech[]) : []))
    .filter((s) => !s.silent)
    .map((s) => localDate(new Date(s.createdAt)))
}
