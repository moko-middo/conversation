import { useEffect, useRef, useState } from 'react'
import { goalFeedback } from '../lib/celebrate'

/** 今日の数が目標にちょうど届いたら、振動・効果音を出して、紙吹雪を少しのあいだ出す（開いたときは出さない） */
export function useGoalCelebration(today: number, goal: number, sound: boolean) {
  const prev = useRef<number | null>(null)
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (prev.current !== null && prev.current < goal && today >= goal) {
      window.setTimeout(() => goalFeedback(sound), 350)
      setShow(true)
      const t = window.setTimeout(() => setShow(false), 3500)
      prev.current = today
      return () => window.clearTimeout(t)
    }
    prev.current = today
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, goal])
  return show
}
