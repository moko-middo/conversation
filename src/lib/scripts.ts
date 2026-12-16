import raw from '../data/topics.json'
import { SPEAKING_CACHE } from './sync'

/**
 * スピーキング練習で完成させたスクリプト。
 * 同じサイトなので、この端末のスピーキング練習の記録（speaking.speeches）をそのまま読める。
 * ほかの端末で作った分は、同期のときに speaking-data/sync.json から読んでおいたもの（conversation.speaking）を使う。
 */

type SpeakingTopic = { id: string; situation: string }
type Speech = { id: string; topicId: string; createdAt: string; text?: Record<string, string> }

export type Script = { speechId: string; title: string; script: string; createdAt: string }

const SLOTS = ['opinion', 'reason', 'example', 'summary']

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}

/** お題ごとに、いちばん新しいスクリプト（新しい順） */
export function loadScripts(): Script[] {
  const cache = read<{ speeches?: Speech[]; myTopics?: SpeakingTopic[] }>(SPEAKING_CACHE, {})
  const topics = new Map<string, string>()
  for (const t of [...(raw as SpeakingTopic[]), ...(cache.myTopics ?? []), ...read<SpeakingTopic[]>('speaking.myTopics', [])])
    topics.set(t.id, t.situation)
  const speeches = new Map<string, Speech>()
  for (const s of [...(cache.speeches ?? []), ...read<Speech[]>('speaking.speeches', [])]) speeches.set(s.id, s)

  const latest = new Map<string, Speech>()
  for (const s of speeches.values()) {
    const prev = latest.get(s.topicId)
    if (!prev || prev.createdAt < s.createdAt) latest.set(s.topicId, s)
  }
  return [...latest.values()]
    .map((s) => ({
      speechId: s.id,
      title: topics.get(s.topicId) ?? 'スピーキング練習のお題',
      script: SLOTS.map((k) => s.text?.[k]?.trim() ?? '').filter(Boolean).join(' '),
      createdAt: s.createdAt,
    }))
    .filter((s) => s.script)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
