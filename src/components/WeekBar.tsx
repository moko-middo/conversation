import { WEEK_BONUS, WEEK_DAYS } from '../lib/week'

/** 今週、声に出して話した日数（英会話とスピーキングを合わせて） */
export function WeekBar({ days }: { days: number }) {
  const left = WEEK_DAYS - days
  const bonus = `${WEEK_BONUS.toLocaleString('ja-JP')}円`
  return (
    <p className="week-bar">
      <span>今週話した日</span>
      <span className="week-dots" aria-label={`${days}日`}>
        {Array.from({ length: WEEK_DAYS }, (_, i) => (
          <i key={i} className={i < days ? 'on' : ''} />
        ))}
      </span>
      <span>{left > 0 ? `あと${left}日で +${bonus}` : `🎉 達成！お財布に +${bonus}`}</span>
    </p>
  )
}
