import { callGeminiJson } from './gemini'

/**
 * 英会話ドリルの中身。
 * イギリス人の同僚役の Gemini が、テーマについて 1 問ずつ質問する。答えるたびに、ひとことアドバイスと次の質問をもらう。
 */

export const QUESTIONS = 5
export const SESSIONS = 'conversation.sessions'

export type Mode = 'detail' | 'dig' | 'push' | 'check' | 'unknown' | 'audience' | 'swap'
export const MODES: Mode[] = ['detail', 'dig', 'push', 'check', 'unknown', 'audience', 'swap']

export const MODE_INFO: Record<Mode, { icon: string; name: string; desc: string; guide: string }> = {
  detail: {
    icon: '🔍',
    name: 'くわしくする',
    desc: '「たとえば？」「どのくらい？」と、具体的に話してもらう質問',
    guide: `Ask for concrete details: examples, numbers, who/when/where, what exactly happened. ("Could you give me an example?", "Roughly how much are we talking?")`,
  },
  dig: {
    icon: '⛏️',
    name: '深掘り',
    desc: '「なぜ？」「それで？」と、理由や考えの奥を聞く質問',
    guide: `Dig deeper into reasons and thinking: why, what led to it, what it means, what would change their mind. Each question builds on the previous answer.`,
  },
  push: {
    icon: '🥊',
    name: '反対される',
    desc: '同僚が反対の意見を言ってくる。ていねいに言い返す練習',
    guide: `Politely but firmly disagree or raise objections, the way a British colleague would ("I'm not entirely convinced…", "Playing devil's advocate…"). The learner must defend or adjust their view.`,
  },
  check: {
    icon: '🤔',
    name: '確認',
    desc: '「つまり〜ということ？」と、ときどき少しずれた理解で確かめてくる',
    guide: `Check understanding by paraphrasing what they said ("So what you're saying is…?", "Just to be clear…"). About half the time, paraphrase slightly WRONG so the learner has to correct you politely.`,
  },
  unknown: {
    icon: '❓',
    name: '答えられない質問',
    desc: 'すぐには答えにくい質問。「確認して後で」などのかわし方を練習',
    guide: `Ask questions the learner probably cannot answer on the spot: specific figures, future plans, other teams' decisions, things outside their control. Good answers buy time, give a partial answer, or promise to follow up.`,
  },
  audience: {
    icon: '👥',
    name: '相手を変える',
    desc: '上司・新人・お客さんなど、質問する人が毎回かわる',
    guide: `Each question comes from a DIFFERENT person in the meeting: e.g. a senior director, a new junior colleague, a client, someone from finance, a non-expert. Start each question by saying who you are in a few words. The learner should adjust tone and detail to that person.`,
  },
  swap: {
    icon: '🔄',
    name: '立場を逆に',
    desc: '自分とは反対の立場に立って答える。相手の気持ちで話す練習',
    guide: `Ask the learner to answer FROM THE OPPOSITE SIDE: argue the view they did not take, or speak as the other person in the situation (the boss, the customer, the one who disagrees). Make clear in each question which side they should speak for.`,
  },
}

export type Topic = {
  /** スピーキング練習のスクリプトのときはそのスピーチの ID */
  speechId?: string
  /** 短い題（日本語） */
  title: string
  /** 自分のスクリプト（英語）。自由テーマのときは空 */
  script?: string
}

export type Turn = {
  question: string
  answer?: string
  /** ひとことアドバイス（日本語） */
  tip?: string
  /** 答えのまちがい（音声入力のまちがいも）を直したもの。内容と長さはそのまま */
  revised?: string
  /** もっと長く・分かりやすく話すための提案（日本語の説明と、足せる英文） */
  ideas?: Idea[]
  /** もっと自然な言い方（英語）。前の版の記録だけ */
  better?: string
}

export type Idea = { ja: string; en: string }

/** 話した語の数 */
export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length

export type Session = {
  id: string
  at: string
  /** 終わった時刻（5 問答えたとき） */
  doneAt?: string
  mode: Mode
  topic: Topic
  turns: Turn[]
  /** 最後のまとめ（日本語） */
  summary?: string
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

const ROLE = `You are a friendly British colleague in a London office, talking with a Japanese colleague who lives in the UK and wants to handle fast British English in long work meetings.
Speak natural, spoken British English (British spelling and expressions, e.g. "fair enough", "I reckon", "have you got"), as you would in a real meeting. Keep each question SHORT: 1–2 sentences, at most about 30 words, so it can be understood by ear.\nThe learner wants to learn to talk at length: ask open questions that invite long, detailed answers.`

function context(topic: Topic, mode: Mode) {
  const m = MODE_INFO[mode]
  return `${ROLE}

Topic of the conversation: ${topic.title}
${topic.script ? `The learner has prepared and practised this talk on the topic (their own words):\n"""\n${topic.script}\n"""\nUse it as the starting point, but do not just ask them to repeat it.\n` : ''}
Practice type: ${m.name} — ${m.guide}
There will be ${QUESTIONS} questions in total.`
}

const history = (turns: Turn[]) =>
  turns
    .filter((t) => t.answer !== undefined)
    .map((t, i) => `Q${i + 1} (you): ${t.question}\nA${i + 1} (learner): ${t.answer}`)
    .join('\n')

/** 最初の質問 */
export async function firstQuestion(topic: Topic, mode: Mode): Promise<string> {
  const r = await callGeminiJson<{ question?: string }>(`${context(topic, mode)}

Ask question 1 now.
Reply in JSON only: {"question": "<your question in English>"}`)
  if (!r.question) throw new Error('質問をもらえませんでした。もう一度どうぞ')
  return String(r.question).trim()
}

// ── 最初の質問を先に考えておく ──────────────────
// テーマをえらんだら、7種類それぞれの最初の質問を裏でまとめて作っておく（はじめるを押したらすぐ聞けるように）。
// 使った質問は消して、次にそのテーマをえらんだときに新しく作る（毎回同じ質問にならないように）

const FIRST = 'conversation.firstQuestions'
type FirstCache = Record<string, Partial<Record<Mode, string>>>
const KEEP = 20 // 覚えておくテーマの数

export const topicKey = (t: Topic) => t.speechId ?? `free:${t.title}`
const readFirst = (): FirstCache => {
  try {
    return JSON.parse(localStorage.getItem(FIRST) ?? '{}') ?? {}
  } catch {
    return {}
  }
}
const writeFirst = (c: FirstCache) => {
  const keys = Object.keys(c).slice(-KEEP)
  localStorage.setItem(FIRST, JSON.stringify(Object.fromEntries(keys.map((k) => [k, c[k]]))))
}
const inflight = new Map<string, Promise<void>>()

/** まだ用意していない種類の最初の質問を、1回の呼び出しでまとめて作っておく */
export function prefetchFirst(topic: Topic): Promise<void> {
  const key = topicKey(topic)
  const missing = MODES.filter((m) => !readFirst()[key]?.[m])
  if (missing.length === 0) return Promise.resolve()
  const running = inflight.get(key)
  if (running) return running
  const p = (async () => {
    const r = await callGeminiJson<Partial<Record<Mode, string>>>(`${ROLE}

Topic of the conversation: ${topic.title}
${topic.script ? `The learner has prepared and practised this talk on the topic (their own words):\n"""\n${topic.script}\n"""\nUse it as the starting point, but do not just ask them to repeat it.\n` : ''}
Write the FIRST question of a ${QUESTIONS}-question practice, separately for each practice type below:
${missing.map((m) => `- "${m}" (${MODE_INFO[m].name}): ${MODE_INFO[m].guide}`).join('\n')}

Reply in JSON only, one question per type: {${missing.map((m) => `"${m}": "<question>"`).join(', ')}}`)
    const cache = readFirst()
    const entry = { ...cache[key] }
    for (const m of missing) {
      const q = r[m]
      if (typeof q === 'string' && q.trim()) entry[m] = q.trim()
    }
    delete cache[key]
    writeFirst({ ...cache, [key]: entry })
  })()
    .catch(() => {}) // 失敗しても、はじめるを押したときに作る
    .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

/** 最初の質問：用意してあればすぐ使う（作っている途中なら待つ）。なければその場で作る */
export async function takeFirst(topic: Topic, mode: Mode): Promise<string> {
  const key = topicKey(topic)
  if (!readFirst()[key]?.[mode]) await inflight.get(key)
  const cache = readFirst()
  const q = cache[key]?.[mode]
  if (!q) return firstQuestion(topic, mode)
  delete cache[key][mode]
  writeFirst(cache)
  return q
}

export type Reply = { revised: string; tip: string; ideas: Idea[]; next: string; summary: string }

/** 答えを直したもの・ひとこと・広げ方の提案と、次の質問（最後の問題なら、まとめ） */
export async function reply(topic: Topic, mode: Mode, turns: Turn[]): Promise<Reply> {
  const n = turns.filter((t) => t.answer !== undefined).length
  const last = n >= QUESTIONS
  const r = await callGeminiJson<Partial<Reply>>(`${context(topic, mode)}

Conversation so far:
${history(turns)}

The learner answered by voice (speech recognition). Recognition often mishears words, e.g. "pop smoke" for "PASMO", "sika" for "Suica": guess what they meant.
IMPORTANT: The learner's main goal is to be able to TALK AT LENGTH in meetings. Long, rambling, detailed answers are GOOD. Never tell them to be shorter, more concise or to summarise. Praise length and detail, and help them say even more.

About their LAST answer (A${n}):
1. "revised": their answer with the mistakes corrected: grammar, wrong words, unnatural phrases and speech-recognition errors. Add punctuation. Keep ALL their ideas, their order and their length — do not shorten, summarise or drop anything, and do not add new ideas. Change as little as possible so they can see what was fixed.
2. "tip": ONE line in Japanese (at most 60 characters): praise how much and how concretely they talked, and say one thing that would make it better from the point of view of the practice type. Never suggest making it shorter.
3. "ideas": 1–2 suggestions to make the answer LONGER and easier to follow (e.g. add a reason, an example, a short story, a comparison with the UK, a feeling, or signposting like "There are a couple of reasons…", "On top of that…", "Anyway, to cut a long story short…"). Each: "ja" = what to add, in Japanese (one short sentence); "en" = 1–2 natural British English sentences they could ADD to their answer.
${last ? `4. "next": "" (this was the last question).
5. "summary": 2–3 sentences in Japanese: how they did across the ${QUESTIONS} answers (praise length and detail first), and one thing to try next time to talk even longer.` : `4. "next": your next question (question ${n + 1}) in English, reacting naturally to what they just said, like a real colleague. Ask in a way that invites a long answer.
5. "summary": "".`}
Reply in JSON only: {"revised": "...", "tip": "...", "ideas": [{"ja": "...", "en": "..."}], "next": "...", "summary": "..."}`)
  const out: Reply = {
    revised: String(r.revised ?? '').trim(),
    tip: String(r.tip ?? '').trim(),
    ideas: (Array.isArray(r.ideas) ? r.ideas : [])
      .slice(0, 2)
      .map((x) => ({ ja: String(x?.ja ?? '').trim(), en: String(x?.en ?? '').trim() }))
      .filter((x) => x.en),
    next: String(r.next ?? '').trim(),
    summary: String(r.summary ?? '').trim(),
  }
  if (!last && !out.next) throw new Error('次の質問をもらえませんでした。もう一度どうぞ')
  return out
}

/** 5 問答え終わった回 */
export const finished = (s: Session) => !!s.doneAt
