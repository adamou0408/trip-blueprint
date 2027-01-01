import { upgrade } from '../src/core/actions'
import { placeOf } from '../src/core/places'
import { bearer, body, enter, Http, json, newToken, sha, type Env } from './index'
import type { Role, Trip } from '../src/core/types'

const CODE_MINUTES = 10
/** 好認的字，沒有 0、O、1、I、L。 */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const shortCode = () => { let s = ''; while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 10) s += LETTERS[b % 31]; return s }
const KEY = 'INSERT INTO people_keys (token_hash, person_id, kind, created_at) VALUES (?, ?, ?, ?)'

export async function personOf(env: Env, token: string | undefined | null, kind: 'device' | 'ai'): Promise<string | null> {
  const r = token && await env.DB.prepare('SELECT person_id FROM people_keys WHERE token_hash = ? AND kind = ?').bind(await sha(token), kind).first<{ person_id: string }>()
  return r ? r.person_id : null
}
export interface Mine { id: string; name: string; role: Role; actor: string; days: number; start: string; where: string[]; updated: string }
/** 這個人的旅行。邀請被收回的不算。 */
export async function tripsOf(env: Env, person: string): Promise<Mine[]> {
  const r = await env.DB.prepare('SELECT t.id, t.data, t.updated_at, p.actor_id, p.role, p.created_at FROM people_trips p JOIN trips t ON t.id = p.trip_id WHERE p.person_id = ? ORDER BY t.updated_at DESC LIMIT 100').bind(person).all<{ id: string; data: string; updated_at: string; actor_id: string; role: Role; created_at: string }>()
  return r.results.flatMap((x) => {
    const t = upgrade(JSON.parse(x.data) as Trip), since = t.invited[x.actor_id]
    if (x.role !== 'planner' && !(since && x.created_at >= since && t.members.some((m) => m.id === x.actor_id))) return []
    return [{ id: x.id, name: t.name, role: x.role, actor: x.actor_id, days: t.days, start: t.start, where: t.stops.map((s) => (s.name === placeOf(s.place).name ? s.name : `${placeOf(s.place).name}${s.name}`)), updated: x.updated_at }]
  })
}
/** 把打得開的一趟放進「我的旅行」，之後自己的其他裝置和 AI 都看得到；拿掉只影響自己。 */
export async function mine(req: Request, env: Env, id: string) {
  const { actor, since } = await enter(req, env, id), given = req.headers.get('x-me'), me = await personOf(env, given ?? bearer(req), 'device')
  if (req.method === 'DELETE') { if (me) await env.DB.batch([env.DB.prepare('DELETE FROM people_trips WHERE person_id = ? AND trip_id = ?').bind(me, id)]); return json({ ok: true }) }
  if (given && !me) throw new Http(401, 'signed_out', '這台已經登出')
  const person = me ?? crypto.randomUUID(), token = me ? undefined : newToken()
  await env.DB.batch([
    ...(token ? [env.DB.prepare(KEY).bind(await sha(token), person, 'device', new Date().toISOString())] : []),
    // 開團的人不會因為打開家人的連結就降級
    env.DB.prepare("INSERT INTO people_trips (person_id, trip_id, actor_id, role, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (person_id, trip_id) DO UPDATE SET actor_id = excluded.actor_id, role = excluded.role, created_at = excluded.created_at WHERE people_trips.role <> 'planner'").bind(person, id, actor.id, actor.role, since),
  ])
  return json({ me: token })
}
export async function people(req: Request, env: Env, what: string): Promise<Response> {
  const at = new Date(), now = at.toISOString()
  if (what === 'claim' && req.method === 'POST') {
    const { code } = await body(req), c = typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
    // 拿出來就刪掉，所以只能用一次
    const row = c.length === 10 && await env.DB.prepare("DELETE FROM people_keys WHERE token_hash = ? AND kind = 'code' RETURNING person_id, created_at").bind(await sha(c)).first<{ person_id: string; created_at: string }>()
    if (!row || Date.parse(row.created_at) < at.getTime() - CODE_MINUTES * 60_000) throw new Http(404, 'not_found', '號碼不對或過期了，請在另一台再拿一組')
    const old = await personOf(env, req.headers.get('x-me'), 'device'), token = newToken()
    await env.DB.batch([
      // 這台原本的旅行和裝置一起併過去；原本的 AI 鑰匙失效，只留一把
      ...(old && old !== row.person_id ? [
        env.DB.prepare('INSERT INTO people_trips (person_id, trip_id, actor_id, role, created_at) SELECT ?, trip_id, actor_id, role, created_at FROM people_trips WHERE person_id = ? ON CONFLICT (person_id, trip_id) DO NOTHING').bind(row.person_id, old),
        env.DB.prepare('DELETE FROM people_trips WHERE person_id = ?').bind(old),
        env.DB.prepare("DELETE FROM people_keys WHERE person_id = ? AND kind <> 'device'").bind(old),
        env.DB.prepare('UPDATE people_keys SET person_id = ? WHERE person_id = ?').bind(row.person_id, old),
      ] : []),
      env.DB.prepare(KEY).bind(await sha(token), row.person_id, 'device', now),
    ])
    return json({ me: token }, 201)
  }
  const token = bearer(req), me = await personOf(env, token, 'device')
  if (!me) throw new Http(401, 'signed_out', '這台已經登出')
  if (what === 'trips' && req.method === 'GET') return json({ trips: (await tripsOf(env, me)).map((t) => ({ id: t.id, ...(t.role === 'planner' ? {} : { as: t.actor }) })) })
  if (what === 'code' && req.method === 'POST') {
    const code = shortCode()
    await env.DB.batch([env.DB.prepare("DELETE FROM people_keys WHERE person_id = ? AND kind = 'code'").bind(me), env.DB.prepare(KEY).bind(await sha(code), me, 'code', now)])
    return json({ code, minutes: CODE_MINUTES }, 201)
  }
  if (what === 'ai-key' && (req.method === 'POST' || req.method === 'DELETE')) {
    const drop = env.DB.prepare("DELETE FROM people_keys WHERE person_id = ? AND kind = 'ai'").bind(me)
    if (req.method === 'DELETE') { await env.DB.batch([drop]); return json({ ok: true }) }
    const key = newToken()
    await env.DB.batch([drop, env.DB.prepare(KEY).bind(await sha(key), me, 'ai', now)])
    return json({ token: key }, 201)
  }
  // 手機掉了：其他裝置、還沒用的號碼、以前每一趟各自的鑰匙都失效，只留這一台
  if (what === 'devices' && req.method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM people_keys WHERE person_id = ? AND token_hash <> ?").bind(me, await sha(token!)),
      env.DB.prepare('DELETE FROM access a USING people_trips p WHERE p.person_id = ? AND a.trip_id = p.trip_id AND a.actor_id = p.actor_id').bind(me),
    ])
    return json({ ok: true })
  }
  throw new Http(404, 'not_found', '沒有這個功能')
}
