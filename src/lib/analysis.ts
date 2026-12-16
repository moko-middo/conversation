import { MODE_INFO, type Session } from './conversation'
import { callGeminiJson } from './gemini'

/**
 * 💬 答え方のくせ（分析タブ）
 * これまでの答えを Gemini に見てもらい、会議で困りそうな答え方のくせをまとめる。結果はこの端末に保存する
 */
export const ANALYSIS = 'conversation.analysis'
/** 分析できる最低の回数 */
export const MIN_SESSIONS = 3
/** 一度に見てもらう答えの数（新しいものから） */
const MAX_ANSWERS = 60

export interface Habit {
  name: string
  how: string
  examples: { said: string; better: string }[]
  tip: string
}
export interface Analysis {
  at: string
  /** 分析に使った回数 */
  n: number
  summary: string
  good: string
  habits: Habit[]
}

export async function analyze(sessions: Session[]): Promise<Analysis> {
  const items = [...sessions]
    .sort((a, b) => b.at.localeCompare(a.at))
    .flatMap((s) => s.turns.filter((t) => t.answer).map((t) => ({ mode: MODE_INFO[s.mode]?.name ?? s.mode, q: t.question, a: t.answer! })))
    .slice(0, MAX_ANSWERS)
  const list = items.map((x, i) => `${i + 1}. [${x.mode}] Q: ${x.q}\n   A: ${x.a}`).join('\n')
  const r = await callGeminiJson<Partial<Analysis>>(`あなたはイギリス在住の日本人向けの英会話の先生です。
学習者はロンドンの職場で、イギリス人の同僚との長い会議で、うまく受け答えできるようになりたいと思っています。
次は、同僚役の質問に、学習者が声で答えたものです（音声入力なので、句読点や大文字、聞き取りの小さなまちがいは気にしないでください）。
[ ] の中は練習の種類です。

${list}

会議での受け答えとして見たときの「答え方のくせ」をまとめてください。文法の細かいまちがいより、
学習者のいちばんの目標は「会議で長く話せるようになること」です。長い答えは良いこととして評価し、「短くまとめる」方向の助言はしないでください。
質問にすぐ答えているか・十分に長く話せているか・具体的か・話を広げられているか・反対されたときの返し方・分からないときのかわし方・
同じ言い回しばかり使っていないか・ていねいさ・つなぎ言葉、などを見てください。
- summary: 全体のようす（日本語で 2〜3 文）
- good: よくできていること（日本語で 1〜2 文）
- habits: 直すと伸びるくせ。大事なものから最大 4 つ
  - name: くせの名前（日本語で短く）
  - how: どんなときに、どうなっているか（日本語で 1〜2 文）
  - examples: 学習者の実際の答えから最大 2 つ。said は答えの一部（英語のまま）、better はイギリス英語での自然な言い方
  - tip: 次の練習で気をつけること（日本語で 1 文）
JSON だけで返してください：{"summary": "...", "good": "...", "habits": [{"name": "...", "how": "...", "examples": [{"said": "...", "better": "..."}], "tip": "..."}]}`)
  return {
    at: new Date().toISOString(),
    n: sessions.length,
    summary: String(r.summary ?? ''),
    good: String(r.good ?? ''),
    habits: (r.habits ?? []).slice(0, 4).map((h) => ({
      name: String(h.name ?? ''),
      how: String(h.how ?? ''),
      examples: (h.examples ?? []).slice(0, 2).map((e) => ({ said: String(e.said ?? ''), better: String(e.better ?? '') })),
      tip: String(h.tip ?? ''),
    })),
  }
}
