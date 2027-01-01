import type { Call } from '../core/actions'
import type { Trip } from '../core/types'

/** 先改畫面，再依序送到伺服器；沒網路時排隊，連上後補送。 */
export type Pending = { name: string; input: unknown; seed: string } | { calls: Call[]; version: number; seed: string }
interface Link { token: string; pending: Pending[] }
interface Hooks { ready(open: boolean): void; waiting(n: number): void; refused(text: string): void; merge(server: Trip, pending: Pending[]): void }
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
export function push(id: string, p: Pending) { const l = box.links[id]; if (!l) return; l.pending.push(p); keep(); void flush(id) }
/** 打開時拿最新的；還有沒送出的就先送。 */
export function pull(id: string) { if (up && box.links[id]) void flush(id, true) }
export async function remove(id: string) {
  const l = box.links[id]
  if (!l) return
  try { await api('DELETE', `/trips/${id}`, { headers: auth(l) }) } catch (e) { if (!(e instanceof Refused && e.status === 404)) throw e }
  delete box.links[id]; keep(); count()
}
async function flush(id: string, refresh = false) {
  const l = box.links[id]
  if (!l || busy.has(id)) return
  busy.add(id)
  try {
    let latest: Trip | undefined
    while (l.pending[0]) {
      try { latest = (await api('POST', `/trips/${id}/${'calls' in l.pending[0] ? 'confirm' : 'actions'}`, { body: l.pending[0], headers: auth(l) })).trip ?? latest }
      catch (e) {
        if (!(e instanceof Refused)) throw e
        // 伺服器不接受：拿掉這一個，畫面回到伺服器的樣子
        hooks?.refused(e.message); refresh = true
      }
      l.pending.shift(); keep()
    }
    if (refresh) latest = (await api('GET', `/trips/${id}`, { headers: auth(l) })).trip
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
