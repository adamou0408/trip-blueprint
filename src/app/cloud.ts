import type { Call, Trip } from '../core/types'

/** 先改畫面，再依序送到伺服器；沒網路時排隊，連上後補送。 */
export type Pending = { name: string; input: unknown; seed: string; seen?: string } | { calls: Call[]; version: number; seed: string }
/** as：用家人的連結打開時，是哪一位 */
interface Link { token: string; pending: Pending[]; as?: string }
interface Hooks { version(id: string): number; ready(open: boolean): void; waiting(n: number): void; refused(text: string): void; merge(server: Trip, pending: Pending[]): void }
export class Refused extends Error { constructor(public status: number, message: string) { super(message) } }

const KEY = 'trip-blueprint:cloud'
const read = (): { code: string; links: Record<string, Link> } => { try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (d?.links) return d } catch { /* 從頭開始 */ } return { code: '', links: {} } }
const box = read()
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(box)) } catch { hooks?.refused('手機空間不足，先不要關掉這一頁') } }
let hooks: Hooks | undefined
let up = false
const busy = new Set<string>()
let retry = 0, wait = 2000

async function api(method: string, path: string, o: { body?: unknown; headers?: Record<string, string> } = {}) {
  const r = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...o.headers }, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: AbortSignal.timeout(15_000) })
  const d = await r.json()
  if (!r.ok) throw r.status < 500 && r.status !== 429 ? new Refused(r.status, String(d.message ?? '伺服器沒有接受')) : new Error('server')
  return d
}
const auth = (l: Link) => ({ authorization: `Bearer ${l.token}` })
const count = () => hooks?.waiting(Object.values(box.links).reduce((n, l) => n + l.pending.length, 0))

export const code = () => box.code
export function setCode(v: string) { box.code = v; keep() }
export async function create(): Promise<Trip> {
  const d = await api('POST', '/trips', { body: {}, headers: { 'x-test-code': encodeURIComponent(box.code) } })
  box.links[d.trip.id] = { token: d.token, pending: [] }; keep()
  return d.trip
}
export const linked = (id: string) => !!box.links[id]
export const who = (id: string) => box.links[id]?.as
/** 打開家人的連結。自己的行程不會被換成家人的身分。 */
export async function join(id: string, token: string): Promise<Trip | null> {
  const have = box.links[id]
  if (have && !have.as) return null
  const d = await api('GET', `/trips/${id}`, { headers: { authorization: `Bearer ${token}` } })
  box.links[id] = { token, pending: have?.pending ?? [], ...(d.me.role === 'planner' ? {} : { as: d.me.id }) }; keep()
  return d.trip
}
async function own(id: string): Promise<Link> {
  await flush(id)
  const l = box.links[id]
  if (!l || l.pending.length) throw new Error('offline')
  return l
}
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
export const aiKey = async (id: string, on: boolean): Promise<string> => { const l = await own(id); return (await api(on ? 'POST' : 'DELETE', `/trips/${id}/ai-key`, { body: on ? {} : undefined, headers: auth(l) })).token ?? '' }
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
  if (!l.as) try { await api('DELETE', `/trips/${id}`, { headers: auth(l) }) } catch (e) { if (!(e instanceof Refused && e.status === 404)) throw e }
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
  const check = () => api('GET', '/health').then((d) => { if (!d.ok || up) return; up = true; h.ready(!!d.open); all() }, () => {})
  void check()
  addEventListener('online', () => { wait = 2000; if (up) all(); else void check() })
  count()
}
