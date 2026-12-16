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
  /** もっと自然な言い方（英語）。なければ空 */
  better?: string
}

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
Speak natural, spoken British English (British spelling and expressions, e.g. "fair enough", "I reckon", "have you got"), as you would in a real meeting. Keep each question SHORT: 1–2 sentences, at most about 30 words, so it can be understood by ear.`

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

export type Reply = { tip: string; better: string; next: string; summary: string }

/** 答えへのひとことアドバイスと、次の質問（最後の問題なら、まとめ） */
export async function reply(topic: Topic, mode: Mode, turns: Turn[]): Promise<Reply> {
  const n = turns.filter((t) => t.answer !== undefined).length
  const last = n >= QUESTIONS
  const r = await callGeminiJson<Partial<Reply>>(`${context(topic, mode)}

Conversation so far:
${history(turns)}

The learner answered by voice (speech recognition), so ignore missing punctuation, capitals and small recognition errors.
1. "tip": ONE short line of advice in Japanese (at most 60 characters) on their LAST answer, from the point of view of the practice type: did they handle the question well in a meeting? Praise what worked, or say the one thing to change. No greetings.
2. "better": one natural British English sentence they could have said instead (or a key phrase from it), only if it clearly helps. Otherwise "".
${last ? `3. "next": "" (this was the last question).
4. "summary": 2–3 sentences in Japanese: how they did across the ${QUESTIONS} answers in this practice type, and one thing to try next time.` : `3. "next": your next question (question ${n + 1}) in English, reacting naturally to what they just said, like a real colleague.
4. "summary": "".`}
Reply in JSON only: {"tip": "...", "better": "...", "next": "...", "summary": "..."}`)
  const out = {
    tip: String(r.tip ?? '').trim(),
    better: String(r.better ?? '').trim(),
    next: String(r.next ?? '').trim(),
    summary: String(r.summary ?? '').trim(),
  }
  if (!last && !out.next) throw new Error('次の質問をもらえませんでした。もう一度どうぞ')
  return out
}

/** 5 問答え終わった回 */
export const finished = (s: Session) => !!s.doneAt
