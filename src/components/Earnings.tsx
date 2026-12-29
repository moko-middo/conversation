import { useState } from 'react'
import { localDate, PRICE, yen, type Earning } from '../lib/earnings'

import { WEEK_BONUS, WEEK_DAYS } from '../lib/week'

const WALLET_URL = 'https://moko-middo.github.io/wallet/'
const HISTORY = 10

const md = (date: string) => {
  const d = new Date(`${date}T12:00:00`)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 英会話でかせいだお金（使い道はお財布アプリで） */
export function Earnings({ ledger, onBack }: { ledger: Earning[]; onBack: () => void }) {
  const [showAll, setShowAll] = useState(false)
  const earned = ledger.reduce((s, e) => s + e.amount, 0)
  const days = new Map<string, Earning[]>()
  for (const e of ledger) {
    const d = localDate(new Date(e.at))
    days.set(d, [...(days.get(d) ?? []), e])
  }
  const history = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]))

  return (
    <section className="rewards">
      <button className="back-link" onClick={onBack}>
        ← もどる
      </button>
      <div className="balance-card">
        <span className="muted small">英会話ドリルでこれまでにかせいだ</span>
        <strong>💰 {yen(earned)}</strong>
        <a className="small" href={WALLET_URL}>
          使い道は、お財布アプリで →
        </a>
      </div>

      <h3 className="section-title">かせいだ履歴</h3>
      {history.length === 0 && <p className="muted small">まだありません。{'1問答えると、ここに入ります。'}</p>}
      <ul className="history">
        {(showAll ? history : history.slice(0, HISTORY)).map(([date, es]) => (
          <li key={date}>
            <div className="history-row">
              <span className="muted small">{md(date)}</span>
              <span>{es.length}回練習</span>
              <strong className="plus">+{yen(es.reduce((s, e) => s + e.amount, 0))}</strong>
            </div>
            <p className="muted small">{es.flatMap((e) => e.detail.map((l) => `${l.label} +${l.amount}`)).join('・')}</p>
          </li>
        ))}
      </ul>
      {!showAll && history.length > HISTORY && (
        <button className="link-btn small more" onClick={() => setShowAll(true)}>
          もっと見る（全 {history.length} 日）
        </button>
      )}

      <details className="earn-rules">
        <summary className="small">お金のもらい方</summary>
        <ul className="small">
          <li>声で1問答えるごと：+{PRICE.voice}円（とちゅうでやめても、もらえます）</li>
          <li>5問やりきる：さらに +{PRICE.finish}円</li>
          <li>🤫 声に出せなかった問題：1問 +{PRICE.silent}円（5問とも声なしなら、やりきって +{PRICE.finishSilent}円）</li>
          <li>月〜日の間に{WEEK_DAYS}日、声に出して話す：+{yen(WEEK_BONUS)}（スピーキングと合わせて数え、お財布アプリに入ります）</li>
        </ul>
      </details>
    </section>
  )
}
