import { useState } from 'react'
import { MODES, type Session } from '../lib/conversation'
import { localDate } from '../lib/earnings'

const WEEK = ['日', '月', '火', '水', '木', '金', '土']

/** 練習した回数で色の濃さを決める（0 / 1回 / 2回 / 3回以上） */
const levelOf = (n: number) => Math.min(n, 3)

/** 履歴タブ: がんばった日がひと目で分かるカレンダー（やる気を出すためのもの）。ほかのアプリと同じ形 */
export function History({ sessions }: { sessions: Session[] }) {
  const now = new Date()
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1))

  const byDay = new Map<string, number>()
  for (const s of sessions) {
    const d = localDate(new Date(s.doneAt ?? s.at))
    byDay.set(d, (byDay.get(d) ?? 0) + 1)
  }
  const answers = sessions.reduce((n, s) => n + s.turns.filter((t) => t.answer).length, 0)
  const tried = MODES.filter((k) => sessions.some((s) => s.mode === k)).length

  const y = month.getFullYear()
  const m = month.getMonth()
  const days = new Date(y, m + 1, 0).getDate()
  const cells: (string | null)[] = [...Array(new Date(y, m, 1).getDay()).fill(null)]
  for (let d = 1; d <= days; d++) cells.push(localDate(new Date(y, m, d)))
  const monthDays = cells.filter((c): c is string => !!c && byDay.has(c))
  const monthCount = monthDays.reduce((s, d) => s + byDay.get(d)!, 0)
  const today = localDate(now)
  const isThisMonth = y === now.getFullYear() && m === now.getMonth()

  return (
    <section className="calendar-page">
      <div className="effort">
        <div>
          <strong>{sessions.length}</strong>
          <span className="small muted">回練習</span>
        </div>
        <div>
          <strong>{answers}</strong>
          <span className="small muted">問答えた</span>
        </div>
        <div>
          <strong>
            {tried}/{MODES.length}
          </strong>
          <span className="small muted">種類ためした</span>
        </div>
      </div>

      <div className="cal-head">
        <button className="link-btn" onClick={() => setMonth(new Date(y, m - 1, 1))} aria-label="前の月">
          ‹
        </button>
        <strong>
          {y}年{m + 1}月
        </strong>
        <button className="link-btn" onClick={() => setMonth(new Date(y, m + 1, 1))} disabled={isThisMonth} aria-label="次の月">
          ›
        </button>
      </div>
      <p className="muted small cal-sum">
        この月：{monthDays.length}日・{monthCount}回
      </p>

      <div className="cal">
        {WEEK.map((w) => (
          <span key={w} className="cal-week small muted">
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />
          const n = byDay.get(d) ?? 0
          return (
            <div key={d} className={`cal-day lv${levelOf(n)}${d === today ? ' today' : ''}`}>
              <span className="cal-date">{Number(d.slice(8))}</span>
              {n > 0 && <span className="cal-n">{n}</span>}
            </div>
          )
        })}
      </div>
      <p className="muted small cal-legend">
        <span className="cal-key lv1" /> 1回　<span className="cal-key lv2" /> 2回　<span className="cal-key lv3" /> 3回以上
      </p>
    </section>
  )
}
