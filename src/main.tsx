import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// 前の版で使っていた、最初の質問だけの置き場（もう使わない）
try {
  localStorage.removeItem('conversation.firstQuestions')
} catch {
  /* 何もしない */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// ホーム画面に追加したとき、オフラインでも開けるようにする
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
