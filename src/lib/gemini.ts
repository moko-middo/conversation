// Gemini を呼ぶ（同僚役の質問・ひとことアドバイス・分析）
// キーはこのブラウザの中にだけ保存する。スピーキング練習・聞き取りドリル（同じサイト）でキーを入れていれば、それを使う

const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest']
const KEY = 'conversation.geminiKey'
const SPEAKING_KEY = 'speaking.geminiKey'
const LISTENING_KEY = 'listening.geminiKey'

const read = (k: string): string => {
  try {
    const v = localStorage.getItem(k)
    return v ? String(JSON.parse(v)) : ''
  } catch {
    return ''
  }
}

/** 自分のキー → スピーキング練習のキー → 聞き取りドリルのキーの順 */
export const sharedGeminiKey = () => read(SPEAKING_KEY) || read(LISTENING_KEY)
export const getGeminiKey = () => read(KEY) || sharedGeminiKey()
export const ownGeminiKey = () => read(KEY)
export const setGeminiKey = (k: string) => (k.trim() ? localStorage.setItem(KEY, JSON.stringify(k.trim())) : localStorage.removeItem(KEY))

export class GeminiError extends Error {}

const textOf = (data: unknown) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((data as any)?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim()

/** 1 回呼ぶ。混んでいる・止まったときは次のモデルへ */
export async function callGemini(prompt: string, json = false): Promise<string> {
  const key = getGeminiKey()
  if (!key) throw new GeminiError('設定タブで Gemini のキーを入れてください')
  let last = ''
  for (const model of MODELS) {
    // 考える設定は世代で書き方が違うので、だめなら外して頼み直す
    for (const thinking of [{ thinkingBudget: 0 }, null]) {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 30_000)
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              maxOutputTokens: 8192,
              ...(json ? { responseMimeType: 'application/json' } : {}),
              ...(thinking ? { thinkingConfig: thinking } : {}),
            },
          }),
          signal: ctrl.signal,
        })
        if (res.ok) {
          const text = textOf(await res.json())
          if (text) return text
          last = '返事が空でした'
          break
        }
        last = `${model}: ${res.status}`
        if (res.status === 401 || res.status === 403) throw new GeminiError('Gemini のキーが使えません（設定タブで確認してください）')
        if (res.status === 400 && thinking) continue
        break
      } catch (e) {
        if (e instanceof GeminiError) throw e
        last = ctrl.signal.aborted ? `${model}: 30秒たっても返事がありません` : `${model}: ${String(e)}`
        break
      } finally {
        clearTimeout(timer)
      }
    }
  }
  throw new GeminiError(`Gemini から返事をもらえませんでした。少し待ってもう一度どうぞ（${last}）`)
}


/** JSON で返してもらって読む（前後に余計な文字があっても読む） */
export async function callGeminiJson<T>(prompt: string): Promise<T> {
  const text = await callGemini(prompt, true)
  const body = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  try {
    return JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)) as T
  } catch {
    throw new GeminiError('Gemini の返事を読めませんでした。もう一度どうぞ')
  }
}
