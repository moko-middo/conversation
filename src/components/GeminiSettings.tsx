import { useState } from 'react'
import { callGemini, ownGeminiKey, setGeminiKey, sharedGeminiKey } from '../lib/gemini'

/** 設定タブの「Gemini のキー」欄（🇬🇧 知る の説明に使う） */
export function GeminiSettings() {
  const [own, setOwn] = useState(ownGeminiKey)
  const [input, setInput] = useState('')
  const [test, setTest] = useState('')
  const shared = sharedGeminiKey()

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    setGeminiKey(input)
    setOwn(ownGeminiKey())
    setInput('')
  }
  const check = async () => {
    setTest('確かめています…')
    const t0 = Date.now()
    try {
      await callGemini('「OK」とだけ返してください')
      setTest(`✅ 使えます（${Math.round((Date.now() - t0) / 1000)}秒）`)
    } catch (e) {
      setTest(`⚠️ ${(e as Error).message}`)
    }
  }

  return (
    <div className="sync">
      <h3 className="section-title">Gemini のキー</h3>
      <p className="muted small">同僚役の質問と、ひとことアドバイスに使います。</p>
      {own ? (
        <p className="sync-status ok">🔑 このアプリ用のキーを使っています</p>
      ) : shared ? (
        <p className="sync-status ok">🔑 スピーキング練習（または聞き取りドリル）で入れたキーを使っています</p>
      ) : (
        <p className="sync-status ng">まだキーがありません</p>
      )}
      <form className="sync-form" onSubmit={save}>
        <input
          type="password"
          placeholder={own || shared ? '別のキーにするときだけ' : 'AIza...'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoComplete="off"
          aria-label="Gemini のキー"
        />
        <button className="primary-btn" type="submit" disabled={!input.trim()}>
          保存
        </button>
      </form>
      <div className="actions backup-actions">
        {own && (
          <button className="sub-btn" onClick={() => (setGeminiKey(''), setOwn(''))}>
            このアプリ用のキーを消す
          </button>
        )}
        {(own || shared) && (
          <button className="sub-btn" onClick={check}>
            使えるか確かめる
          </button>
        )}
      </div>
      {test && <p className="small">{test}</p>}
      <p className="muted small">キーはこのブラウザの中だけに保存され、同期のファイルには入りません。</p>
    </div>
  )
}
