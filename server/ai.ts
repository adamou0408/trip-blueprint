import { ActionError, execute, type Actor, type Ctx } from '../src/core/actions'
import { simulated, talk } from '../src/core/chat'
import type { SpecRow } from '../src/core/spec'
import type { Trip } from '../src/core/types'
import { claudeBrain, Down, lookUp, meter, type Said } from './brain'
import { bearer, body, enter, Http, json, sha, type Env } from './index'
import { personOf } from './people'
import { standing, type Standing } from './usage'

/** off：沒有金鑰；其他是額度。畫面照這個說明現在是真的還是模擬的。 */
export type AiState = Standing | 'off'
/** 正在查的旅行，和上一次查的結果。重新啟動就忘記，已經放進去的草稿還在。 */
const jobs = new Map<string, { running: boolean; note: string }>()
const WHY = { today: '你今天的份用完了，明天再接著查', month: '這個月的額度用完了，下個月 1 號恢復', down: '現在連不上 Claude，等一下再試' } as const

/** 額度算在誰身上：同一個人的手機和電腦算一份。 */
async function payer(req: Request, env: Env, id: string, actor: Actor): Promise<string> {
  const me = await personOf(env, bearer(req), 'device')
    ?? (await env.DB.prepare('SELECT person_id FROM people_trips WHERE trip_id = ? AND actor_id = ? ORDER BY created_at LIMIT 1').bind(id, actor.id).first<{ person_id: string }>())?.person_id
  return me ?? (await sha(`${id}:${actor.id}`)).slice(0, 36)
}
const stateOf = async (env: Env, person: string, kind: 'chat' | 'fill' = 'chat'): Promise<AiState> => (env.AI ? standing(env, person, kind) : 'off')

/** run：用最新的行程執行一個功能並存好，由 index.ts 提供，和 MCP 走同一條。 */
export async function ai(req: Request, env: Env, id: string, what: 'ai' | 'chat' | 'fill', ctx: (a: Actor) => Ctx, run: (name: string, input: unknown) => Promise<unknown>) {
  const { actor, trip } = await enter(req, env, id)
  if (actor.role === 'viewer') throw new ActionError('forbidden', '你沒有這個權限')
  const person = await payer(req, env, id, actor), c: Ctx = { ...ctx(actor), via: 'ai' }
  if (what === 'ai') return json({ state: await stateOf(env, person), running: false, note: '', ...jobs.get(id) })
  const given = await body(req)
  if (what === 'chat') return chat(env, trip, person, c, given)

  // 定案後只有開團的人能改，草稿也一樣；先擋，不要花了錢才發現
  if (trip.settled && actor.role !== 'planner') throw new ActionError('forbidden', '已經定案，想改就提議')
  const field = typeof given.field === 'string' ? given.field : undefined
  if (jobs.get(id)?.running) return json({ state: await stateOf(env, person), running: true, note: '' }, 202)
  const state = await stateOf(env, person, 'fill')
  if (state !== 'on' && state !== 'near') return json({ state, running: false, note: state === 'off' ? '' : WHY[state] })
  jobs.set(id, { running: true, note: '' })
  const read = async () => { const now = await enter(req, env, id), r = (name: string, input: unknown) => execute(now.trip, name, input, { ...ctx(now.actor), via: 'ai' }).result; return { trip: r('trip.read', {}) as Trip, spec: r('spec.read', { missing: !field }) as SpecRow[], submit: (drafts: unknown[]) => run('draft.submit', { drafts }) } }
  void lookUp(meter(env, person, 'fill'), read, field, () => new Date()).then((n) => (n ? `查好 ${n} 件，看一下要不要用` : '這次沒有查到能用的'), (e) => {
    if (e instanceof Down) return WHY[e.why]
    if (e instanceof Http || e instanceof ActionError) return e.message
    console.error('unexpected', e instanceof Error ? e.name : 'error'); return '查到一半停了，已經放進去的還在'
  }).then((note) => { jobs.set(id, { running: false, note }) })
  return json({ state, running: true, note: '' }, 202)
}
/** 真的能用就用真的；不能用就改用模擬的，並且說清楚。 */
async function chat(env: Env, trip: Trip, person: string, c: Ctx, { text, at, before }: Record<string, unknown>) {
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new Http(400, 'invalid', '內容格式不對')
  const when = typeof at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) ? at : c.now().slice(0, 16)
  const said = (Array.isArray(before) ? before.slice(-6) : []).filter((l): l is Said => typeof l?.text === 'string').map((l) => ({ me: !!l.me, text: l.text }))
  let state = await stateOf(env, person)
  if (state === 'on' || state === 'near') {
    try { return json({ turn: await talk(trip, text, claudeBrain(meter(env, person, 'chat'), c, said), c, when), simulated: false, state }) }
    catch (e) { if (!(e instanceof Down)) throw e; if (e.why !== 'down') state = e.why; else return json({ turn: await talk(trip, text, simulated, c, when), simulated: true, state: 'down' }) }
  }
  return json({ turn: await talk(trip, text, simulated, c, when), simulated: true, state })
}
