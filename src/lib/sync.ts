import { STORAGE_SYNCED } from '../hooks/useLocalStorage'
import { SESSIONS, type Session } from './conversation'
import { EARNINGS, earningLedger } from './earnings'

/**
 * スピーキング練習と共通の非公開リポジトリ（moko-middo/speaking-data）の conversation.json に記録を保存し、複数の端末で同じ記録を使う。
 * ほかのアプリ（聞き取りドリル・スピーキング練習）の src/lib/sync.ts と同じ仕組み。
 *
 * - トークンはこの端末の localStorage（conversation.sync）にだけ置く。同期のファイルには入れない
 *   この端末でスピーキング練習を同期していれば、その鍵をそのまま使う（同じリポジトリなので）
 * - 合わせ方は「前回の同期のときの内容」を基準にした 3 方向マージ
 *   - 練習した回（一覧）: 両方で増えたものは両方残し、どちらかで消したものは消す
 *   - かせいだ記録（conversation.earnings）: 合わせたあとの練習した回から作り直す。お財布アプリが読む
 * - スピーキング練習のスクリプト（sync.json）は読むだけ（題えらびに使う）
 */

export const SYNC_REPO = { owner: 'moko-middo', repo: 'speaking-data', path: 'conversation.json' }
const CONFIG_KEY = 'conversation.sync'
const BASE_KEY = 'conversation.sync.base'
/** スピーキング練習の同期の設定（同じ鍵を使えるように読む） */
const SPEAKING_CONFIG = 'speaking.sync'
/** スピーキング練習の記録（GitHub から読んだもの。この端末に置いておくだけ） */
export const SPEAKING_CACHE = 'conversation.speaking'

const KEYS = [SESSIONS, EARNINGS]

type Data = Record<string, unknown>

export interface SyncConfig {
  token: string
  lastSyncedAt?: string
  error?: string
}

export function loadConfig(): SyncConfig | null {
  try {
    const own = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null')
    if (own) return own
    // この端末でスピーキング練習を同期していれば、その鍵ではじめる
    const token = JSON.parse(localStorage.getItem(SPEAKING_CONFIG) ?? 'null')?.token
    if (!token) return null
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ token }))
    return { token }
  } catch {
    return null
  }
}

export function saveConfig(config: SyncConfig | null) {
  if (config) localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
  else {
    localStorage.removeItem(CONFIG_KEY)
    localStorage.removeItem(BASE_KEY)
  }
}

// ── 合わせ方 ──────────────────────────────────

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** 同じ回が両方にあるときは、先まで進んだほうを残す（答えるたびに記録するので、古いほうで上書きしないように） */
const further = (a: Session, b: Session) =>
  Number(!!a.doneAt) - Number(!!b.doneAt) || a.turns.length - b.turns.length

function mergeList(local: unknown, remote: unknown, base: unknown) {
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Session[]) : [])
  const l = arr(local)
  const r = arr(remote)
  const baseIds = new Set(arr(base).map((x) => x.id))
  const localIds = new Set(l.map((x) => x.id))
  const remoteIds = new Set(r.map((x) => x.id))
  const out = new Map<string, Session>()
  for (const x of [...r, ...l]) {
    // 前回の同期のときにあって、どちらかで消えたものは消したとみなす
    if (baseIds.has(x.id) && (!localIds.has(x.id) || !remoteIds.has(x.id))) continue
    const prev = out.get(x.id)
    if (!prev || further(x, prev) >= 0) out.set(x.id, x)
  }
  return [...out.values()].sort((a, b) => a.at.localeCompare(b.at))
}

export function merge(local: Data, remote: Data, base: Data): Data {
  const sessions = mergeList(local[SESSIONS], remote[SESSIONS], base[SESSIONS])
  return { [SESSIONS]: sessions, [EARNINGS]: earningLedger(sessions) }
}

// ── GitHub とのやりとり ──────────────────────────

const url = (path = SYNC_REPO.path) => `https://api.github.com/repos/${SYNC_REPO.owner}/${SYNC_REPO.repo}/contents/${path}`
const headers = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
})

const toBase64 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(bin)
}
const fromBase64 = (b64: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))

class SyncError extends Error {}

function explain(status: number) {
  if (status === 401) return '鍵（トークン）が正しくないか、期限が切れています'
  if (status === 403) return '鍵に書き込みの権限がありません（Contents: Read and write にしてください）'
  if (status === 404) return 'リポジトリ speaking-data が見つかりません（鍵で選んだリポジトリを確認してください）'
  return `GitHub との通信に失敗しました（${status}）`
}

async function fetchRemote(token: string): Promise<{ data: Data; sha?: string }> {
  const res = await fetch(url(), { headers: headers(token), cache: 'no-store' })
  if (res.status === 404) {
    // ファイルがまだない（はじめての同期）か、リポジトリが見えないかを区別する
    const repo = await fetch(`https://api.github.com/repos/${SYNC_REPO.owner}/${SYNC_REPO.repo}`, { headers: headers(token) })
    if (!repo.ok) throw new SyncError(explain(repo.status))
    return { data: {} }
  }
  if (!res.ok) throw new SyncError(explain(res.status))
  const body = await res.json()
  return { data: JSON.parse(fromBase64(body.content)).data ?? {}, sha: body.sha }
}

async function pushRemote(token: string, data: Data, sha?: string) {
  const content = toBase64(JSON.stringify({ app: 'conversation', version: 1, savedAt: new Date().toISOString(), data }, null, 1))
  const res = await fetch(url(), {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify({ message: `sync ${new Date().toISOString()}`, content, ...(sha ? { sha } : {}) }),
  })
  if (res.status === 409 || res.status === 422) return false // ほかの端末が先に書いた
  if (!res.ok) throw new SyncError(explain(res.status))
  return true
}

const readLocal = (): Data => {
  const d: Data = {}
  for (const key of KEYS) {
    const v = localStorage.getItem(key)
    if (v !== null) d[key] = JSON.parse(v)
  }
  return d
}

/** スピーキング練習のスクリプトとお題を読んで、この端末に置いておく（書きこまない） */
async function fetchSpeaking(token: string) {
  const res = await fetch(url('sync.json'), { headers: headers(token), cache: 'no-store' })
  if (!res.ok) return
  const data = JSON.parse(fromBase64((await res.json()).content)).data ?? {}
  const cache = { speeches: data['speaking.speeches'] ?? [], myTopics: data['speaking.myTopics'] ?? [] }
  if (!same(cache, JSON.parse(localStorage.getItem(SPEAKING_CACHE) ?? 'null'))) {
    localStorage.setItem(SPEAKING_CACHE, JSON.stringify(cache))
    window.dispatchEvent(new Event(STORAGE_SYNCED))
  }
}

let running: Promise<void> | null = null

/**
 * GitHub と同期する。GitHub の内容を読み、手元と合わせて、変わったところを両方に書く。
 * 同時に呼ばれたら 1 回にまとめる。結果は設定（lastSyncedAt / error）に残す
 */
export function syncNow(): Promise<void> {
  running ??= (async () => {
    const config = loadConfig()
    if (!config) return
    try {
      await fetchSpeaking(config.token)
      for (let attempt = 0; attempt < 3; attempt++) {
        const remote = await fetchRemote(config.token)
        const local = readLocal()
        const base: Data = JSON.parse(localStorage.getItem(BASE_KEY) ?? '{}')
        const merged = merge(local, remote.data, base)
        if (!same(merged, local)) {
          for (const [k, v] of Object.entries(merged)) localStorage.setItem(k, JSON.stringify(v))
          window.dispatchEvent(new Event(STORAGE_SYNCED))
        }
        if (!same(merged, remote.data) && !(await pushRemote(config.token, merged, remote.sha))) continue
        localStorage.setItem(BASE_KEY, JSON.stringify(merged))
        saveConfig({ token: config.token, lastSyncedAt: new Date().toISOString() })
        return
      }
      throw new SyncError('ほかの端末と同時に保存したため、同期できませんでした。もう一度お試しください')
    } catch (e) {
      const message = e instanceof SyncError ? e.message : '通信できませんでした（電波のよいところで自動でやり直します）'
      saveConfig({ ...config, error: message })
    } finally {
      window.dispatchEvent(new Event(SYNC_CHANGED))
    }
  })().finally(() => {
    running = null
  })
  return running
}

/** 同期の状態（最後に同期した時刻・エラー）が変わったときのイベント */
export const SYNC_CHANGED = 'conversation-sync-changed'

let timer: number | undefined
/** 少し待ってから同期する */
export function scheduleSync(ms = 3_000) {
  if (!loadConfig()) return
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void syncNow(), ms)
}
