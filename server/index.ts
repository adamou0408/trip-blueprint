import { ids } from '../src/core/ids'
import { ActionError, confirm, createTrip, execute, type Call, type Actor, type Ctx } from '../src/core/actions'
import type { LogEntry, Role, Trip } from '../src/core/types'

/** 只用到 D1 的這幾個方法，測試時可以換成本機的 SQLite。 */
export interface Stmt { bind(...v: unknown[]): Stmt; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> }
export interface Db { prepare(sql: string): Stmt; batch(s: Stmt[]): Promise<unknown> }
export interface Env { DB: Db; TEST_CODE?: string; ASSETS?: { fetch(r: Request): Promise<Response> } }

const MAX_BODY = 64 * 1024
const STATUS = { unknown: 404, forbidden: 403, invalid: 400, confirm: 409, stale: 409, blocked: 422 } as const
class Http extends Error { constructor(public status: number, public code: string, message: string) { super(message) } }

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } })
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
/** seed 由手機產生：兩邊算出同樣的編號；網路斷掉重送，也認得出是同一個修改。 */
const ctx = (actor: Actor, seed = `s${crypto.randomUUID().slice(0, 13)}`): Ctx => ({ actor, via: 'screen', now: () => new Date().toISOString(), newId: ids(seed) })

async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text()
  if (text.length > MAX_BODY) throw new Http(413, 'too_large', '內容太大')
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch { /* 下面回報 */ }
  throw new Http(400, 'invalid', '內容格式不對')
}
/** 沒有鑰匙、鑰匙不對、行程不存在，都回一樣的答案。 */
async function enter(req: Request, env: Env, id: string): Promise<{ actor: Actor; trip: Trip }> {
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w-]{20,100})$/)?.[1]
  const a = token && await env.DB.prepare('SELECT actor_id, name, role FROM access WHERE token_hash = ? AND trip_id = ?').bind(await sha(token), id).first<{ actor_id: string; name: string; role: Role }>()
  const row = a && await env.DB.prepare('SELECT data, version FROM trips WHERE id = ?').bind(id).first<{ data: string; version: number }>()
  if (!a || !row) throw new Http(404, 'not_found', '找不到這趟旅行')
  const log = await env.DB.prepare('SELECT entry FROM trip_log WHERE trip_id = ? AND version <= ? ORDER BY version').bind(id, row.version).all<{ entry: string }>()
  return { actor: { id: a.actor_id, name: a.name, role: a.role }, trip: { ...JSON.parse(row.data), version: row.version, log: log.results.map((l) => JSON.parse(l.entry) as LogEntry) } }
}
const bare = ({ log: _l, version: _v, ...t }: Trip) => JSON.stringify(t)

async function create(req: Request, env: Env) {
  // 測試期間要有通行碼才能建立；沒設定就全部關閉
  let given = req.headers.get('x-test-code') ?? ''
  try { given = decodeURIComponent(given) } catch { /* 照原樣比 */ }
  if (!env.TEST_CODE || await sha(given) !== await sha(env.TEST_CODE)) throw new Http(403, 'closed', '測試中，還沒開放')
  const { name } = await body(req)
  const c = ctx({ id: 'owner', name: '規劃者', role: 'planner' })
  const made = createTrip({ name: typeof name === 'string' ? name.slice(0, 60) : '' }, c)
  const trip = { ...made, id: crypto.randomUUID() }
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`
  const at = c.now(), me = trip.members[0]!
  await env.DB.batch([
    env.DB.prepare('INSERT INTO trips (id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(trip.id, trip.version, bare(trip), at, at),
    env.DB.prepare('INSERT INTO trip_log (trip_id, version, entry) VALUES (?, ?, ?)').bind(trip.id, trip.version, JSON.stringify(trip.log[0])),
    env.DB.prepare('INSERT INTO access (token_hash, trip_id, actor_id, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha(token), trip.id, me.id, me.name, 'planner', at),
  ])
  return json({ trip, token }, 201)
}
/** 執行一個功能。別人剛好同時改，就用最新的行程再試。 */
async function act(req: Request, env: Env, id: string, ai: boolean) {
  const { name, input, seed, calls, version } = await body(req)
  if (seed !== undefined && !(typeof seed === 'string' && /^[a-z0-9]{12,20}$/.test(seed))) throw new Http(400, 'invalid', '內容格式不對')
  if (ai && !(Number.isInteger(version) && Array.isArray(calls) && calls.length > 0 && calls.length <= 20 && calls.every((c) => typeof c?.name === 'string'))) throw new Http(400, 'invalid', '內容格式不對')
  if (!ai && typeof name !== 'string') throw new Http(400, 'invalid', '沒有說要做什麼')
  for (let tries = 0; ; tries++) {
    const { actor, trip } = await enter(req, env, id)
    if (seed && trip.log.some((l) => l.id.startsWith(`${seed}-`))) return json({ result: null, version: trip.version, trip })
    const c = ctx(actor, seed as string | undefined)
    // AI 的提案由人確認過才會送到這裡；行程在那之後變了，就要重看
    const r = ai ? { trip: confirm(trip, { calls: calls as Call[], version: version as number, summaries: [], changes: [] }, { ...c, via: 'ai' }), result: null } : execute(trip, name as string, input, c)
    if (r.trip.version === trip.version) return json({ result: r.result, version: trip.version })
    const added = r.trip.log.slice(trip.log.length)
    try {
      await env.DB.batch([
        ...added.map((e, i) => env.DB.prepare('INSERT INTO trip_log (trip_id, version, entry) VALUES (?, ?, ?)').bind(id, trip.version + 1 + i, JSON.stringify(e))),
        env.DB.prepare('UPDATE trips SET version = ?, data = ?, updated_at = ? WHERE id = ? AND version = ?').bind(r.trip.version, bare(r.trip), added.at(-1)!.at, id, trip.version),
      ])
    } catch (e) {
      if (!/UNIQUE|PRIMARY KEY/i.test(String(e))) throw e
      if (tries < 3) continue
      throw new ActionError('stale', '大家同時在改，請再試一次')
    }
    return json({ result: r.result, version: r.trip.version, trip: r.trip })
  }
}

/** 整趟刪掉，紀錄和鑰匙一起刪。只有規劃者能做，AI 沒有這個入口。 */
async function remove(req: Request, env: Env, id: string) {
  if ((await enter(req, env, id)).actor.role !== 'planner') throw new ActionError('forbidden', '你沒有這個權限')
  await env.DB.batch(['DELETE FROM trip_log WHERE trip_id = ?', 'DELETE FROM access WHERE trip_id = ?', 'DELETE FROM trips WHERE id = ?'].map((q) => env.DB.prepare(q).bind(id)))
  return json({ ok: true })
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const path = new URL(req.url).pathname
  try {
    if (path === '/api/health' && req.method === 'GET') return json({ ok: true, open: !!env.TEST_CODE })
    if (path === '/api/trips' && req.method === 'POST') return await create(req, env)
    const m = path.match(/^\/api\/trips\/([\w-]{1,64})(\/actions|\/confirm)?$/)
    if (m && !m[2] && req.method === 'GET') return json({ trip: (await enter(req, env, m[1]!)).trip })
    if (m && !m[2] && req.method === 'DELETE') return await remove(req, env, m[1]!)
    if (m?.[2] && req.method === 'POST') return await act(req, env, m[1]!, m[2] === '/confirm')
    if (path.startsWith('/api/')) throw new Http(404, 'not_found', '沒有這個功能')
    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('not found', { status: 404 })
  } catch (e) {
    if (e instanceof ActionError) return json({ error: e.code, message: e.message }, STATUS[e.code])
    if (e instanceof Http) return json({ error: e.code, message: e.message }, e.status)
    console.error('unexpected', e instanceof Error ? e.name : 'error')
    return json({ error: 'server', message: '系統出錯，行程沒有改到' }, 500)
  }
}
export default { fetch: handle }
