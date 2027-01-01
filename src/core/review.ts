import { addDays } from './road'
import type { Call, Day, Item, Spot, Trip } from './types'

/** 幫我看行程順不順：只用行程和查到的資料，沒有的資料不判斷。 */
export interface Finding { id: string; day: number; kind: 'closed' | 'far' | 'rush' | 'clash' | 'rest' | 'meal' | 'rain'; text: string; /** 改法，和改了會怎樣 */ fix?: { label: string; calls: Call[] } }
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
const WEEK = '日一二三四五六'
const MEAL = /餐|吃|市場|夜市/, LOGI = /火車|飛機|搭|開車|機場|公車|車站|回家|出發|入境|入住|退房|行李|休息|午睡|明天|早餐|回房/
const spotOf = (t: Trip, i: Item): Spot | undefined => t.spots.find((s) => i.title.includes(s.name))
const isSight = (t: Trip, i: Item) => !!spotOf(t, i) || !(MEAL.test(i.title) || LOGI.test(i.title))
/** 兩點直線幾公里；路程一定更長。 */
export function kmApart(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180, h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}
const weekday = (t: Trip, n: number) => new Date(`${addDays(t.start, n)}T00:00:00Z`).getUTCDay()
/** 空著的整點，從 from 往後找。 */
function free(d: Day, from: number, taken: number[] = []): string | null { for (let m = from; m <= 21 * 60; m += 30) if ([...d.items.map((i) => mins(i.time)), ...taken].every((x) => Math.abs(x - m) >= 30)) return clock(m); return null }

export function review(t: Trip): Finding[] {
  const out: Finding[] = [], slow = t.members.some((m) => m.age !== 'adult'), nap = t.members.some((m) => m.age === 'kid' || m.needs.includes('要午睡')), cap = slow ? 2 : 3
  const sights = t.plan.map((d) => d.items.filter((i) => isSight(t, i)))
  const open = (s: Spot | undefined, n: number) => !t.start || !s?.closed?.includes(weekday(t, n))
  const spotAt = (n: number) => sights[n]!.map((i) => spotOf(t, i)?.at).filter((x) => !!x)
  /** 搬去哪一天：有開、不擠、不遠，不放在移動日。 */
  const roomier = (i: Item, from: number) => { const s = spotOf(t, i), ok = t.plan.map((_, n) => n).filter((n) => n !== from && t.plan[n]!.kind !== 'move' && t.plan[n]!.kind !== 'rest' && sights[n]!.length < cap && open(s, n) && (!s?.at || spotAt(n).every((p) => kmApart(p, s.at!) <= 30))); return ok.sort((a, b) => sights[a]!.length - sights[b]!.length)[0] }
  const move = (i: Item, from: number, calls: Call[] = []): Finding['fix'] => { const to = roomier(i, from); return to === undefined ? undefined : { label: `${i.title}搬到第 ${to + 1} 天`, calls: [...calls, { name: 'item.move', input: { id: i.id, day: t.plan[to]!.id } }] } }
  const put = (f: Omit<Finding, 'fix'>, fix?: Finding['fix']) => out.push({ ...f, ...(fix ? { fix } : {}) })
  t.plan.forEach((d, n) => {
    const list = sights[n]!, moved = new Set<string>(), taken: number[] = []
    for (const i of list) {
      const s = spotOf(t, i)
      if (open(s, n)) continue
      moved.add(i.id)
      // 整天對調：那天的重點也要有開，兩天都沒有訂好的事
      const swap = t.plan.findIndex((x, k) => k !== n && x.kind === d.kind && d.kind !== 'move' && ![...d.items, ...x.items].some((y) => y.fixed) && list.every((y) => open(spotOf(t, y), k)) && sights[k]!.every((y) => open(spotOf(t, y), n)))
      put({ id: `closed:${i.id}`, day: n, kind: 'closed', text: `${s!.name}星期${WEEK[weekday(t, n)]}沒開` }, i.fixed ? undefined : swap >= 0 ? { label: `第 ${n + 1} 天和第 ${swap + 1} 天對調`, calls: [{ name: 'day.swap', input: { a: d.id, b: t.plan[swap]!.id } }] } : move(i, n))
    }
    for (let k = 1; k < list.length; k++) {
      const a = spotOf(t, list[k - 1]!), b = spotOf(t, list[k]!)
      if (!a?.at || !b?.at || moved.has(list[k]!.id)) continue
      const km = Math.round(kmApart(a.at, b.at))
      if (km > 30) { moved.add(list[k]!.id); put({ id: `far:${list[k]!.id}`, day: n, kind: 'far', text: `${a.name}到${b.name}直線就有 ${km} 公里` }, list[k]!.fixed ? undefined : move(list[k]!, n)) }
    }
    if (list.length > cap) { const i = [...list].reverse().find((x) => !x.fixed && !moved.has(x.id)); put({ id: `rush:${d.id}`, day: n, kind: 'rush', text: `${list.length} 個地方，${slow ? '有長輩或小孩會太趕' : '有點趕'}` }, i && move(i, n)) }
    for (let k = 1; k < d.items.length; k++) {
      const a = d.items[k - 1]!, b = d.items[k]!
      if (a.time !== b.time) continue
      const loose = b.fixed ? a : b, to = loose.fixed ? null : free(d, mins(a.time) + 60, taken)
      if (to) taken.push(mins(to))
      put({ id: `clash:${b.id}`, day: n, kind: 'clash', text: `${a.time} 排了兩件事：${a.title}、${b.title}` }, to ? { label: `${loose.title}改到 ${to}`, calls: [{ name: 'item.update', input: { id: loose.id, time: to } }] } : undefined)
    }
    if (d.kind !== 'main' || !list.length) return
    if (!d.items.some((i) => MEAL.test(i.title) && mins(i.time) >= 660 && mins(i.time) <= 840)) { const at = free(d, 720); put({ id: `meal:${d.id}`, day: n, kind: 'meal', text: '沒有留吃午餐的時間' }, at && mins(at) <= 840 ? { label: `${at} 加午餐`, calls: [{ name: 'item.add', input: { day: d.id, time: at, title: '午餐' } }] } : undefined) }
    if (nap && !d.items.some((i) => /休息|午睡/.test(i.title))) { const at = free(d, 840); put({ id: `rest:${d.id}`, day: n, kind: 'rest', text: '小孩沒有午睡時間' }, at && mins(at) <= 960 ? { label: `${at} 加休息`, calls: [{ name: 'item.add', input: { day: d.id, time: at, title: '休息、午睡' } }] } : undefined) }
    const main = list[0]!, s = spotOf(t, main), dry = t.spots.find((x) => x.rain && x !== s && open(x, n) && (!x.at || !s?.at || kmApart(x.at, s.at) <= 30))
    if (!main.backup && !s?.rain && dry) put({ id: `rain:${d.id}`, day: n, kind: 'rain', text: `${main.title}下雨沒有備案` }, { label: `備案放${dry.name}`, calls: [{ name: 'item.update', input: { id: main.id, backup: dry.name } }] })
  })
  return out
}
/** 還看不出來的事，要說清楚。 */
export const reviewGaps = (t: Trip): string[] => { const used = t.spots.filter((s) => t.plan.some((d) => d.items.some((i) => i.title.includes(s.name)))); return [used.some((s) => !s.closed) || !used.length ? '公休' : '', used.some((s) => !s.at) || !used.length ? '遠近' : '', !t.start ? '星期幾' : ''].filter(Boolean) }
