import { ai } from './ai'
import type { Claude } from './brain'
import { serve } from './mcp'
import { mine, people, personOf, tripsOf } from './people'
import { weather } from './weather'
import { ids } from '../src/core/ids'
import { ActionError, clash, confirm, createTrip, execute, upgrade, type Actor, type Ctx } from '../src/core/actions'
import type { Call, LogEntry, Role, Trip, Via } from '../src/core/types'

/** 存檔只用到這幾個方法，實作在 pg.ts。 */
export interface Stmt { bind(...v: unknown[]): Stmt; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> }
export interface Db { prepare(sql: string): Stmt; batch(s: Stmt[]): Promise<unknown> }
export interface Env { DB: Db; TEST_CODE?: string; /** 真的 Claude；沒有金鑰就沒有這一項，照舊用模擬的 */ AI?: Claude }

export const MAX_BODY = 64 * 1024
const STATUS = { unknown: 404, forbidden: 403, invalid: 400, confirm: 409, stale: 409, blocked: 422 } as const
export class Http extends Error { constructor(public status: number, public code: string, message: string) { super(message) } }

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } })
export const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
/** seed 由手機產生：兩邊算出同樣的編號；網路斷掉重送，也認得出是同一個修改。 */
const ctx = (actor: Actor, seed = `s${crypto.randomUUID().slice(0, 13)}`): Ctx => ({ actor, via: 'screen', now: () => new Date().toISOString(), newId: ids(seed) })

export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text()
  if (text.length > MAX_BODY) throw new Http(413, 'too_large', '內容太大')
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch { /* 下面回報 */ }
  throw new Http(400, 'invalid', '內容格式不對')
}
export const bearer = (req: Request) => req.headers.get('authorization')?.match(/^Bearer ([\w-]{20,100})$/)?.[1]
export const newToken = () => `${crypto.randomUUID()}${crypto.randomUUID()}`
/** 沒有鑰匙、鑰匙不對、行程不存在，都回一樣的答案。 */
export async function enter(req: Request, env: Env, id: string, via: Via = 'screen'): Promise<{ actor: Actor; trip: Trip; since: string }> {
  const token = bearer(req), hash = token && await sha(token)
  interface Seat { actor_id: string; name: string; role: Role; created_at: string }
  // 先認這一趟自己的鑰匙，再認這個人的裝置或 AI
  const a = hash && (await env.DB.prepare('SELECT actor_id, name, role, created_at FROM access WHERE token_hash = ? AND trip_id = ? AND via = ?').bind(hash, id, via).first<Seat>()
    ?? await env.DB.prepare("SELECT t.actor_id, '' AS name, t.role, t.created_at FROM people_keys k JOIN people_trips t ON t.person_id = k.person_id WHERE k.token_hash = ? AND t.trip_id = ? AND k.kind = ?").bind(hash, id, via === 'ai' ? 'ai' : 'device').first<Seat>())
  const row = a && await env.DB.prepare('SELECT data, version FROM trips WHERE id = ?').bind(id).first<{ data: string; version: number }>()
  if (!a || !row) throw new Http(404, 'not_found', '找不到這趟旅行')
  const data = upgrade(JSON.parse(row.data))
  // 家人的連結要還在邀請名單上，而且是邀請之後發的；被收回或拿掉就打不開
  const since = data.invited[a.actor_id], who = data.members.find((m) => m.id === a.actor_id)
  if (a.role !== 'planner' && !(who && since && a.created_at >= since)) throw new Http(404, 'not_found', '找不到這趟旅行')
  const log = await env.DB.prepare('SELECT entry FROM trip_log WHERE trip_id = ? AND version <= ? ORDER BY version').bind(id, row.version).all<{ entry: string }>()
  return { since: a.created_at, actor: { id: a.actor_id, name: who?.name ?? (a.name || '規劃者'), role: a.role }, trip: { ...data, version: row.version, log: log.results.map((l) => JSON.parse(l.entry) as LogEntry) } }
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
  const token = newToken()
  const at = c.now(), me = trip.members[0]!
  await env.DB.batch([
    env.DB.prepare('INSERT INTO trips (id, version, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(trip.id, trip.version, bare(trip), at, at),
    env.DB.prepare('INSERT INTO trip_log (trip_id, version, entry) VALUES (?, ?, ?)').bind(trip.id, trip.version, JSON.stringify(trip.log[0])),
    env.DB.prepare('INSERT INTO access (token_hash, trip_id, actor_id, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha(token), trip.id, me.id, me.name, 'planner', at),
  ])
  return json({ trip, token }, 201)
}
/** 存下新版本；別人剛好先存了就回 false，什麼都不會寫進去。 */
async function save(env: Env, was: Trip, next: Trip, also: Stmt[] = []): Promise<boolean> {
  const added = next.log.slice(was.log.length)
  try {
    await env.DB.batch([
      ...added.map((e, i) => env.DB.prepare('INSERT INTO trip_log (trip_id, version, entry) VALUES (?, ?, ?)').bind(was.id, was.version + 1 + i, JSON.stringify(e))),
      ...(added.length ? [env.DB.prepare('UPDATE trips SET version = ?, data = ?, updated_at = ? WHERE id = ? AND version = ?').bind(next.version, bare(next), added.at(-1)!.at, was.id, was.version)] : []),
      ...also,
    ])
    return true
  } catch (e) { if (/UNIQUE|PRIMARY KEY/i.test(String(e))) return false; throw e }
}
const busy = () => new ActionError('stale', '大家同時在改，請再試一次')
/** 執行一個功能。別人剛好同時改，就用最新的行程再試。 */
async function act(req: Request, env: Env, id: string, ai: boolean) {
  const { name, input, seed, seen, calls, version } = await body(req)
  if (seed !== undefined && !(typeof seed === 'string' && /^[a-z0-9]{12,20}$/.test(seed))) throw new Http(400, 'invalid', '內容格式不對')
  if (ai && !(Number.isInteger(version) && Array.isArray(calls) && calls.length > 0 && calls.length <= 20 && calls.every((c) => typeof c?.name === 'string'))) throw new Http(400, 'invalid', '內容格式不對')
  if (!ai && typeof name !== 'string') throw new Http(400, 'invalid', '沒有說要做什麼')
  for (let tries = 0; ; tries++) {
    const { actor, trip } = await enter(req, env, id)
    if (seed && trip.log.some((l) => l.id.startsWith(`${seed}-`))) return json({ result: null, version: trip.version, trip })
    const c = ctx(actor, seed as string | undefined)
    // 一起編：別人剛改過同一欄，先請人看過，不直接蓋掉
    const other = !ai && typeof seen === 'string' ? clash(trip, name as string, input, seen, actor.id) : null
    if (other) throw new ActionError('stale', `${other}剛改過這裡，看一下再改`)
    // AI 的提案由人確認過才會送到這裡；行程在那之後變了，就要重看
    const r = ai ? { trip: confirm(trip, { calls: calls as Call[], version: version as number, summaries: [], changes: [] }, { ...c, via: 'ai' }), result: null } : execute(trip, name as string, input, c)
    if (r.trip.version === trip.version) return json({ result: r.result, version: trip.version })
    if (!await save(env, trip, r.trip)) { if (tries < 3) continue; throw busy() }
    return json({ result: r.result, version: r.trip.version, trip: r.trip })
  }
}

/** 幫一位家人做一條連結。連結只回傳這一次，資料庫只存雜湊。 */
async function invite(req: Request, env: Env, id: string) {
  const { member } = await body(req)
  for (let tries = 0; ; tries++) {
    const { actor, trip } = await enter(req, env, id)
    const c = ctx(actor), next = execute(trip, 'member.invite', { member }, c).trip
    const m = next.members.find((x) => x.id === member)!, token = newToken()
    const key = env.DB.prepare('INSERT INTO access (token_hash, trip_id, actor_id, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha(token), id, m.id, m.name, 'companion', c.now())
    if (await save(env, trip, next, [key])) return json({ token, trip: next }, 201)
    if (tries >= 3) throw busy()
  }
}
/** 給自己的 AI 一把鑰匙：一人一趟只有一把，做新的舊的就失效，也能收回。資料庫只存雜湊。 */
async function aiKey(req: Request, env: Env, id: string) {
  const { actor, trip } = await enter(req, env, id)
  if (actor.role === 'viewer') throw new ActionError('forbidden', '你沒有這個權限')
  const drop = env.DB.prepare("DELETE FROM access WHERE trip_id = ? AND actor_id = ? AND via = 'ai'").bind(id, actor.id)
  if (req.method === 'DELETE') { await env.DB.batch([drop]); return json({ ok: true }) }
  const token = newToken(), name = trip.members.find((m) => m.id === actor.id)?.name ?? actor.name
  await env.DB.batch([drop, env.DB.prepare("INSERT INTO access (token_hash, trip_id, actor_id, name, role, created_at, via) VALUES (?, ?, ?, ?, ?, ?, 'ai')").bind(await sha(token), id, actor.id, name, actor.role, new Date().toISOString())])
  return json({ token }, 201)
}
/** AI 執行一個功能：權限照鑰匙的主人，別人同時改就用最新的再試。 */
async function asAi(req: Request, env: Env, id: string, key: Via, name: string, input: unknown) {
  for (let tries = 0; ; tries++) {
    const { actor, trip } = await enter(req, env, id, key)
    const r = execute(trip, name, input, { ...ctx(actor), via: 'ai' })
    if (r.trip.version === trip.version || await save(env, trip, r.trip)) return r.result
    if (tries >= 3) throw busy()
  }
}
/** AI 從這裡進來（MCP）。鑰匙只認一趟；查詢和填草稿都用同一套功能，其他叫不動。 */
async function mcp(req: Request, env: Env) {
  // 網頁不該連進來，帶 Origin 的一律不收，擋掉惡意網站借用這台電腦的位址
  if (req.headers.has('origin')) throw new Http(403, 'forbidden', '只給 AI 程式使用')
  const token = bearer(req)
  const row = token && await env.DB.prepare("SELECT trip_id FROM access WHERE token_hash = ? AND via = 'ai'").bind(await sha(token)).first<{ trip_id: string }>()
  const me = row ? null : await personOf(env, token, 'ai')
  if (!row && !me) return new Response(JSON.stringify({ error: 'unauthorized', message: '鑰匙不對或已經收回' }), { status: 401, headers: { 'content-type': 'application/json', 'www-authenticate': 'Bearer', 'cache-control': 'no-store' } })
  /** 沒說哪一趟：只有一趟就用那一趟，好幾趟就要說清楚，不猜 */
  const which = async (trip?: string) => {
    if (row) return row.trip_id
    if (trip) return trip
    const all = await tripsOf(env, me!)
    if (all.length !== 1) throw new ActionError('invalid', all.length ? '有好幾趟旅行，先用 list_trips 看，再用 trip 指定一趟' : '還沒有旅行，請先在旅行藍圖開一趟')
    return all[0]!.id
  }
  return serve(req, async (name, input, tripId) => asAi(req, env, await which(tripId), 'ai', name, input), me ? async () => (await tripsOf(env, me)).map(({ actor: _a, ...t }) => t) : undefined)
}
/** 分享：做連結、看被複製幾次、全部收回。權限和內容都由「做出分享版」決定。 */
async function shares(req: Request, env: Env, id: string) {
  const { cost } = req.method === 'POST' ? await body(req) : {}
  const { actor, trip } = await enter(req, env, id)
  const c = ctx(actor), made = execute(trip, 'share.preview', { cost: cost !== false }, c).result
  if (req.method === 'POST') {
    const token = newToken()
    await env.DB.prepare('INSERT INTO shares (token_hash, trip_id, data, created_at) VALUES (?, ?, ?, ?)').bind(await sha(token), id, JSON.stringify(made), c.now()).first()
    return json({ token }, 201)
  }
  if (req.method === 'DELETE') await env.DB.prepare('DELETE FROM shares WHERE trip_id = ?').bind(id).first()
  const n = await env.DB.prepare('SELECT COUNT(*)::int AS links, COALESCE(SUM(copies), 0)::int AS copies FROM shares WHERE trip_id = ?').bind(id).first()
  return json(n)
}
/** 拿到分享連結的人：不用登入，只看得到分享當下的那一份。 */
async function shared(req: Request, env: Env) {
  const token = bearer(req)
  const q = req.method === 'POST' ? 'UPDATE shares SET copies = copies + 1 WHERE token_hash = ? RETURNING data' : 'SELECT data FROM shares WHERE token_hash = ?'
  const row = token && await env.DB.prepare(q).bind(await sha(token)).first<{ data: string }>()
  if (!row) throw new Http(404, 'not_found', '這個分享已經收回')
  return json({ shared: JSON.parse(row.data) })
}

/** 整趟刪掉，紀錄、鑰匙和分享一起刪。只有規劃者能做，AI 沒有這個入口。 */
async function remove(req: Request, env: Env, id: string) {
  if ((await enter(req, env, id)).actor.role !== 'planner') throw new ActionError('forbidden', '你沒有這個權限')
  await env.DB.batch(['DELETE FROM trip_log WHERE trip_id = ?', 'DELETE FROM access WHERE trip_id = ?', 'DELETE FROM people_trips WHERE trip_id = ?', 'DELETE FROM shares WHERE trip_id = ?', 'DELETE FROM trips WHERE id = ?'].map((q) => env.DB.prepare(q).bind(id)))
  return json({ ok: true })
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const path = new URL(req.url).pathname
  try {
    if (path === '/api/health' && req.method === 'GET') return json({ ok: true, open: !!env.TEST_CODE, ai: !!env.AI })
    if (path === '/api/weather' && req.method === 'GET') return await weather(new URL(req.url))
    if (path === '/api/trips' && req.method === 'POST') return await create(req, env)
    if (path === '/api/shared' && (req.method === 'GET' || req.method === 'POST')) return await shared(req, env)
    const s = path.match(/^\/api\/trips\/([\w-]{1,64})\/(invites|shares|ai-key|mine|ai|chat|fill)$/)
    if (s?.[2] === 'invites' && req.method === 'POST') return await invite(req, env, s[1]!)
    if (s?.[2] === 'shares' && ['GET', 'POST', 'DELETE'].includes(req.method)) return await shares(req, env, s[1]!)
    if (s?.[2] === 'ai-key' && ['POST', 'DELETE'].includes(req.method)) return await aiKey(req, env, s[1]!)
    if (s?.[2] === 'mine' && ['POST', 'DELETE'].includes(req.method)) return await mine(req, env, s[1]!)
    if (s && ((s[2] === 'ai' && req.method === 'GET') || ((s[2] === 'chat' || s[2] === 'fill') && req.method === 'POST'))) return await ai(req, env, s[1]!, s[2], ctx, (name, input) => asAi(req, env, s[1]!, 'screen', name, input))
    if (path.startsWith('/api/me/')) return await people(req, env, path.slice(8))
    if (path === '/api/mcp') return await mcp(req, env)
    const m = path.match(/^\/api\/trips\/([\w-]{1,64})(\/actions|\/confirm)?$/)
    if (m && !m[2] && req.method === 'GET') { const { trip, actor } = await enter(req, env, m[1]!); if (new URL(req.url).searchParams.get('have') === String(trip.version)) return json({ same: true }); return json({ trip, me: { id: actor.id, role: actor.role } }) }
    if (m && !m[2] && req.method === 'DELETE') return await remove(req, env, m[1]!)
    if (m?.[2] && req.method === 'POST') return await act(req, env, m[1]!, m[2] === '/confirm')
    throw new Http(404, 'not_found', '沒有這個功能')
  } catch (e) {
    if (e instanceof ActionError) return json({ error: e.code, message: e.message }, STATUS[e.code])
    if (e instanceof Http) return json({ error: e.code, message: e.message }, e.status)
    console.error('unexpected', e instanceof Error ? e.name : 'error')
    return json({ error: 'server', message: '系統出錯，行程沒有改到' }, 500)
  }
}
