import { kidShareOf, perHead, sum } from './estimate'
import { mustLeft } from './hopes'
import { mustOpen, OPEN_STATIONS, openChecks, templateOf } from './template'
import type { CostKey, Range, StationId, Trip } from './types'

const KEYS: CostKey[] = ['food', 'wear', 'stay', 'move', 'ticket', 'other']
export const range = (t: Trip): Range => sum(KEYS.map((k) => t.costs[k]?.range))

/** 每日行程排出來的金額，不和查到的總額重複計算。 */
export function planned(t: Trip): Record<CostKey, number> {
  const out = { food: 0, wear: 0, stay: 0, move: 0, ticket: 0, other: 0 }
  for (const d of t.plan) for (const c of [d.cost, ...d.items.map((i) => i.cost)]) for (const k of KEYS) out[k] += c[k] ?? 0
  return out
}
export function budget(t: Trip) {
  const p = planned(t)
  const r = range(t)
  return {
    range: r, cap: t.cap, planned: KEYS.reduce((n, k) => n + p[k], 0),
    lines: KEYS.filter((k) => t.costs[k] || p[k]).map((k) => ({ key: k, line: t.costs[k] ?? null, planned: p[k] })),
    /** ok 一定夠；tight 可能超過；over 最低也超過 */
    verdict: t.cap === null || !r[1] ? null : r[0] > t.cap ? 'over' as const : r[1] > t.cap ? 'tight' as const : 'ok' as const,
    history: t.ranges,
    /** 食衣住行攤開：每一類多少、大人小孩每人多少。沒有資料的 line 是 null，先不估 */
    parts: KEYS.map((k) => {
      const line = t.costs[k] ?? null, share = kidShareOf(k, t.kidShare, t.stops.some((s) => s.place !== 'taiwan'))
      return { key: k, line, planned: p[k], share, ...(line ? perHead(line.range, t.members, share) : { adult: null, kid: null }) }
    }),
  }
}
export function statusOf(t: Trip) {
  const stations = OPEN_STATIONS.map((id) => ({
    id, name: templateOf(t.template).stations.find((s) => s.id === id)!.name, status: t.steps[id].status, open: openChecks(t, id).length, must: mustOpen(t, id).length,
  }))
  const done = stations.filter((s) => s.status === 'done').length
  // 要重新確認的先做，再來是還沒做的；略過的不再催
  const pick = (st: string) => stations.find((s) => s.status === st)
  return {
    stations, done, total: stations.length,
    next: (pick('recheck') ?? pick('todo') ?? null) as { id: StationId; name: string; status: string; open: number } | null,
    recheck: stations.filter((s) => s.status === 'recheck').map((s) => s.name),
    skipped: stations.filter((s) => s.status === 'skipped').map((s) => s.name),
    open: stations.reduce((n, s) => n + s.open, 0),
    /** 漏了就走不成、還沒勾的 */
    must: stations.reduce((n, s) => n + s.must, 0),
    proposals: t.proposals.filter((p) => p.status === 'open').length,
    /** 還沒排進行程的「一定要」 */
    mustLeft: mustLeft(t).length,
    deadline: t.deadlines[0] ?? null,
    range: range(t),
    ready: t.steps.ready.status === 'done' && !pick('recheck'),
  }
}
