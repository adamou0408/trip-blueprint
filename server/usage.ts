import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { Env } from './index'

/** 上限（美元）。每月的是 AdamOu 2027-01-01 定的，不加值；每人每天的是避免一個人一下用完。 */
export const MONTH_USD = 200
export const DAY_USD = 5
/** 用到這裡就先說一聲 */
const NEAR_USD = 160
/** 送出前先佔多少：一次最多大概會花到的錢，回來再照實結帳。 */
export const HOLD = { chat: 0.5, fill: 2 } as const
export type Kind = keyof typeof HOLD
/** on 可以用；near 可以用但這個月快用完；today 這個人今天用完；month 這個月用完 */
export type Standing = 'on' | 'near' | 'today' | 'month'

/** 每百萬字元組的美元：送出、回答、讀快取、寫快取（2027-01-01 官方價目）。備援的模型照較貴的算。 */
const PRICE: Record<string, [number, number, number, number]> = { 'claude-opus-5-6': [4, 20, 0.2, 5] }
const DEAR: [number, number, number, number] = [5, 25, 0.5, 6.25]
const SEARCH_USD = 0.01
interface Used { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
const price = (u: Used, model: string) => { const [i, o, r, w] = PRICE[model] ?? DEAR; return (u.input_tokens * i + u.output_tokens * o + (u.cache_read_input_tokens ?? 0) * r + (u.cache_creation_input_tokens ?? 0) * w) / 1e6 }
/** 這一次花了多少美元。總計和逐次加起來不一樣時，算多的那個。 */
export function costOf(m: BetaMessage): number {
  const steps = (m.usage.iterations ?? []).reduce((n, x) => n + price(x, ('model' in x && x.model) || m.model), 0)
  return Math.max(price(m.usage, m.model), steps) + (m.usage.server_tool_use?.web_search_requests ?? 0) * SEARCH_USD
}

const micros = (usd: number) => Math.ceil(usd * 1e6)
/** 月份照 UTC，和官方的每月上限一樣；每天照台灣時間，使用者才看得懂「明天」。 */
const periods = (at: Date) => ({ month: at.toISOString().slice(0, 7), day: new Date(at.getTime() + 8 * 3600_000).toISOString().slice(0, 10) })
const SUMS = 'SELECT COALESCE(SUM(micros), 0)::float8 AS month, COALESCE(SUM(micros) FILTER (WHERE person = ? AND day = ?), 0)::float8 AS today FROM ai_usage WHERE month = ?'

export async function standing(env: Env, person: string, kind: Kind = 'chat', at = new Date()): Promise<Standing> {
  const p = periods(at), r = (await env.DB.prepare(SUMS).bind(person, p.day, p.month).first<{ month: number; today: number }>())!, h = micros(HOLD[kind])
  return r.month + h > micros(MONTH_USD) ? 'month' : r.today + h > micros(DAY_USD) ? 'today' : r.month >= micros(NEAR_USD) ? 'near' : 'on'
}
/** 先佔一份額度；不夠就回 null，什麼都不會送出去。 */
export async function hold(env: Env, person: string, kind: Kind, at = new Date()): Promise<string | null> {
  const id = crypto.randomUUID(), p = periods(at), h = micros(HOLD[kind])
  await env.DB.batch([
    // 一次只讓一個人佔，兩個人同時按也不會一起超過
    env.DB.prepare('SELECT pg_advisory_xact_lock(20270102)'),
    env.DB.prepare(`INSERT INTO ai_usage (id, at, month, day, person, kind, state, micros) SELECT ?::text, ?::text, ?::text, ?::text, ?::text, ?::text, 'held', ?::int FROM (${SUMS}) s WHERE s.month + ?::float8 <= ?::float8 AND s.today + ?::float8 <= ?::float8`)
      .bind(id, at.toISOString(), p.month, p.day, person, kind, h, person, p.day, p.month, h, micros(MONTH_USD), h, micros(DAY_USD)),
  ])
  return await env.DB.prepare('SELECT 1 FROM ai_usage WHERE id = ?').bind(id).first() ? id : null
}
/** 照實結帳。沒有送成功就是 0。 */
export async function settle(env: Env, id: string, m: BetaMessage | null) {
  const u = m?.usage, into = u ? u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : 0
  await env.DB.prepare("UPDATE ai_usage SET state = 'done', micros = ?, tokens_in = ?, tokens_out = ?, searches = ? WHERE id = ?").bind(m ? micros(costOf(m)) : 0, into, u?.output_tokens ?? 0, u?.server_tool_use?.web_search_requests ?? 0, id).first()
}
