import type { Turn } from '../core/chat'
import type { Call, Trip } from '../core/types'

/** 先改畫面，再依序送到伺服器；沒網路時排隊，連上後補送。 */
export type Pending = { name: string; input: unknown; seed: string; seen?: string } | { calls: Call[]; version: number; seed: string }
/** as：用家人的連結打開時，是哪一位 */
interface Link { token: string; pending: Pending[]; as?: string; /** 已經放進「我的」，改用這台裝置的鑰匙 */ mine?: true }
interface Hooks { version(id: string): number; ready(open: boolean, ai: boolean): void; waiting(n: number): void; refused(text: string): void; merge(server: Trip, pending: Pending[]): void; add(server: Trip): void; gone(ids: string[]): void }
export class Refused extends Error { constructor(public status: number, message: string) { super(message) } }

const KEY = 'trip-blueprint:cloud'
const read = (): { code: string; /** 這台裝置的鑰匙 */ me?: string; links: Record<string, Link> } => { try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (d?.links) return d } catch { /* 從頭開始 */ } return { code: '', links: {} } }
const box = read()
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(box)) } catch { hooks?.refused('手機空間不足，先不要關掉這一頁') } }
let hooks: Hooks | undefined
let up = false
const busy = new Set<string>()
let retry = 0, wait = 2000

async function api(method: string, path: string, o: { body?: unknown; headers?: Record<string, string>; /** 最多等幾毫秒 */ wait?: number } = {}) {
  const r = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...o.headers }, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: AbortSignal.timeout(o.wait ?? 15_000) })
  const d = await r.json()
  if (!r.ok) throw r.status < 500 && r.status !== 429 ? new Refused(r.status, String(d.message ?? '伺服器沒有接受')) : new Error('server')
  return d
}
const auth = (l: Link) => ({ authorization: `Bearer ${l.mine && box.me ? box.me : l.token}` })
const asMe = () => (box.me ? { 'x-me': box.me } : undefined)
const count = () => hooks?.waiting(Object.values(box.links).reduce((n, l) => n + l.pending.length, 0))

export const code = () => box.code
export function setCode(v: string) { box.code = v; keep() }
export async function create(): Promise<Trip> {
  const d = await api('POST', '/trips', { body: {}, headers: { 'x-test-code': encodeURIComponent(box.code) } })
  box.links[d.trip.id] = { token: d.token, pending: [] }; keep(); void sync()
  return d.trip
}
export const linked = (id: string) => !!box.links[id]
export const who = (id: string) => box.links[id]?.as
/** 打開家人的連結。自己的行程不會被換成家人的身分。 */
export async function join(id: string, token: string): Promise<Trip | null> {
  const have = box.links[id]
  if (have && !have.as) return null
  const d = await api('GET', `/trips/${id}`, { headers: { authorization: `Bearer ${token}` } })
  box.links[id] = { token, pending: have?.pending ?? [], ...(d.me.role === 'planner' ? {} : { as: d.me.id }) }; keep(); void sync()
  return d.trip
}
async function own(id: string): Promise<Link> {
  await flush(id)
  const l = box.links[id]
  if (!l || l.pending.length) throw new Error('offline')
  return l
}
/** 伺服器上的 Claude：on、near 是真的；today、month 是額度用完；down 是連不上；off 是還沒接。 */
export interface Brain { state: 'on' | 'near' | 'today' | 'month' | 'down' | 'off'; running: boolean; note: string }
export const brain = async (id: string): Promise<Brain> => api('GET', `/trips/${id}/ai`, { headers: auth(box.links[id]!) })
/** 先把還沒送出的送完，Claude 看到的才是最新的。 */
export const chat = async (id: string, body: unknown): Promise<{ turn: Turn; simulated: boolean; state: Brain['state'] }> => { const l = await own(id); return api('POST', `/trips/${id}/chat`, { body, headers: auth(l), wait: 120_000 }) }
export const lookUp = async (id: string, field?: string): Promise<Brain> => { const l = await own(id); return api('POST', `/trips/${id}/fill`, { body: { field }, headers: auth(l) }) }
const site = () => `${location.origin}${location.pathname}`
/** 鑰匙放在 # 後面，不會送到伺服器的瀏覽紀錄。 */
export async function invite(id: string, member: string): Promise<string> {
  const l = await own(id), d = await api('POST', `/trips/${id}/invites`, { body: { member }, headers: auth(l) })
  hooks?.merge(d.trip, l.pending)
  return `${site()}#join=${id}.${d.token}`
}
export async function share(id: string, cost: boolean): Promise<string> {
  const l = await own(id)
  return `${site()}#trip=${(await api('POST', `/trips/${id}/shares`, { body: { cost }, headers: auth(l) })).token}`
}
const self = async () => { await sync(); if (!box.me) await sync(); if (!box.me) throw new Refused(0, '先開一趟旅行'); return { authorization: `Bearer ${box.me}` } }
/** 一把鑰匙，自己的每一趟都能用。 */
export const aiKey = async (on: boolean): Promise<string> => (await api(on ? 'POST' : 'DELETE', '/me/ai-key', { body: on ? {} : undefined, headers: await self() })).token ?? ''
export const pairCode = async (): Promise<string> => (await api('POST', '/me/code', { body: {}, headers: await self() })).code
/** 輸入另一台給的號碼，兩台的旅行合在一起。 */
export async function claim(code: string) {
  await sync()
  box.me = (await api('POST', '/me/claim', { body: { code }, headers: asMe() })).me; keep()
  await sync()
}
export const kickOthers = async () => { await api('DELETE', '/me/devices', { headers: await self() }) }
export const isMe = () => !!box.me
let syncing: Promise<void> | undefined
/** 把這台打得開的都放進「我的」，再把別台的拿過來。一次只跑一個，才不會變成兩個人。 */
export const sync = (): Promise<void> => (syncing ??= (async () => {
  if (!up) return
  try {
    for (const [id, l] of Object.entries(box.links)) if (!l.mine) {
      try { const d = await api('POST', `/trips/${id}/mine`, { body: {}, headers: { ...auth(l), ...asMe() } }); if (d.me) box.me = d.me; l.mine = true; keep() }
      catch (e) { if (e instanceof Refused && e.status === 401) throw e; if (!(e instanceof Refused)) return }
    }
    if (!box.me) return
    const key = { authorization: `Bearer ${box.me}` }, list = (await api('GET', '/me/trips', { headers: key })).trips as { id: string; as?: string }[]
    for (const x of list) if (!box.links[x.id]) {
      const d = await api('GET', `/trips/${x.id}`, { headers: key })
      box.links[x.id] = { token: '', pending: [], mine: true, ...(x.as ? { as: x.as } : {}) }; keep(); hooks?.add(d.trip)
    }
    const gone = Object.entries(box.links).filter(([id, l]) => l.mine && !l.pending.length && !list.some((x) => x.id === id)).map(([id]) => id)
    for (const id of gone) delete box.links[id]
    if (gone.length) { keep(); hooks?.gone(gone) }
  } catch (e) {
    // 被別台登出：這台的鑰匙不能用了，留著的只剩最後看到的樣子
    if (e instanceof Refused && e.status === 401) { delete box.me; for (const [id, l] of Object.entries(box.links)) if (l.mine) delete box.links[id]; keep(); hooks?.refused('這台已經登出，不會再跟其他裝置同步') }
  }
})().finally(() => { syncing = undefined }))
export interface Shares { links: number; copies: number }
export const shares = async (id: string, drop = false): Promise<Shares> => api(drop ? 'DELETE' : 'GET', `/trips/${id}/shares`, { headers: auth(box.links[id]!) })
export const shared = async (token: string, copied = false) => (await api(copied ? 'POST' : 'GET', '/shared', { headers: { authorization: `Bearer ${token}` } })).shared
export function push(id: string, p: Pending) { const l = box.links[id]; if (!l) return; l.pending.push(p); keep(); void flush(id) }
/** 打開時拿最新的；還有沒送出的就先送。 */
export function pull(id: string) { if (up && box.links[id]) void flush(id, true) }
export async function remove(id: string) {
  const l = box.links[id]
  if (!l) return
  // 家人只是從自己的手機拿掉，行程還在
  if (l.as) { if (l.mine) try { await api('DELETE', `/trips/${id}/mine`, { headers: auth(l) }) } catch (e) { if (!(e instanceof Refused)) throw e } }
  else try { await api('DELETE', `/trips/${id}`, { headers: auth(l) }) } catch (e) { if (!(e instanceof Refused && e.status === 404)) throw e }
  delete box.links[id]; keep(); count()
}
async function flush(id: string, refresh = false) {
  const l = box.links[id]
  if (!l || busy.has(id)) return
  busy.add(id)
  let force = false
  try {
    let latest: Trip | undefined
    while (l.pending[0]) {
      try { latest = (await api('POST', `/trips/${id}/${'calls' in l.pending[0] ? 'confirm' : 'actions'}`, { body: l.pending[0], headers: auth(l) })).trip ?? latest }
      catch (e) {
        if (!(e instanceof Refused)) throw e
        // 伺服器不接受：拿掉這一個，畫面回到伺服器的樣子
        hooks?.refused(e.message); refresh = force = true
      }
      l.pending.shift(); keep()
    }
    if (refresh) latest = (await api('GET', `/trips/${id}${latest || force ? '' : `?have=${hooks?.version(id) ?? 0}`}`, { headers: auth(l) })).trip ?? latest
    if (latest && box.links[id]) hooks?.merge(latest, l.pending)
    wait = 2000
  } catch (e) {
    if (e instanceof Refused) hooks?.refused('這趟旅行在伺服器上找不到了')
    else { clearTimeout(retry); retry = window.setTimeout(all, wait); wait = Math.min(wait * 2, 60_000) }
  } finally { busy.delete(id); count() }
  if (l.pending.length && wait === 2000) void flush(id)
}
function all() { for (const [id, l] of Object.entries(box.links)) if (l.pending.length) void flush(id) }

/** 沒有伺服器時（例如試用頁），全部照舊存在手機。 */
export function start(h: Hooks) {
  hooks = h
  const check = () => api('GET', '/health').then((d) => { if (!d.ok || up) return; up = true; h.ready(!!d.open, !!d.ai); all(); void sync() }, () => {})
  void check()
  addEventListener('online', () => { wait = 2000; if (up) all(); else void check() })
  count()
}
