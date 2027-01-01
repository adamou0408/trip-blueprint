import { kmApart, moveOn, spotStop, stopOn } from './legs'
import { addDays } from './road'
import { isLogi, isMeal, isSight as sightIn, overBy, sightsIn } from './pace'
import type { Call, Day, Item, Spot, Trip } from './types'

/** 幫我看行程順不順：只用行程和查到的資料，沒有的資料不判斷。 */
export interface Finding { id: string; day: number; kind: 'town' | 'go' | 'closed' | 'far' | 'rush' | 'clash' | 'rest' | 'meal' | 'rain' | 'full' | 'none'; text: string; /** 改法，和改了會怎樣 */ fix?: { label: string; calls: Call[] } }
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
const WEEK = '日一二三四五六'
const spotOf = (t: Trip, i: Item): Spot | undefined => t.spots.find((s) => i.title.includes(s.name))
const isSight = (t: Trip, i: Item) => sightIn(t.spots, i)
const weekday = (t: Trip, n: number) => new Date(`${addDays(t.start, n)}T00:00:00Z`).getUTCDay()
/** 空著的整點，從 from 往後找。 */
function free(d: Day, from: number, taken: number[] = []): string | null { for (let m = from; m <= 21 * 60; m += 30) if ([...d.items.map((i) => mins(i.time)), ...taken].every((x) => Math.abs(x - m) >= 30)) return clock(m); return null }

export function review(t: Trip): Finding[] {
  const out: Finding[] = [], slow = t.members.some((m) => m.age !== 'adult'), nap = t.members.some((m) => m.age === 'kid' || m.needs.includes('要午睡')), cap = slow ? 2 : 3
  const sights = t.plan.map((d) => d.items.filter((i) => isSight(t, i)))
  const open = (s: Spot | undefined, n: number) => !t.start || !s?.closed?.includes(weekday(t, n))
  const spotAt = (n: number) => sights[n]!.map((i) => spotOf(t, i)?.at).filter((x) => !!x)
  /** 人在不在那一站：換站那天，兩邊都算。看不出來的不說。 */
  const inTown = (s: Spot | undefined, n: number) => { const k = s ? spotStop(t, s) : null; return k === null || k === stopOn(t, n) || (n > 0 && k === stopOn(t, n - 1)) }
  /** 看得出在哪一站的，去那一站的日子；看不出來的，只在原本那一站裡搬。 */
  const here = (s: Spot | undefined, n: number, from: number) => { const k = s ? spotStop(t, s) : null; return stopOn(t, n) === (k ?? stopOn(t, from)) }
  /** 搬去哪一天：人在那裡、有開、不擠、不遠，不放在移動日。 */
  const roomier = (i: Item, from: number) => { const s = spotOf(t, i), ok = t.plan.map((_, n) => n).filter((n) => n !== from && here(s, n, from) && t.plan[n]!.kind !== 'move' && t.plan[n]!.kind !== 'rest' && sights[n]!.length < cap && inTown(s, n) && open(s, n) && (!s?.at || spotAt(n).every((p) => kmApart(p, s.at!) <= 30))); return ok.sort((a, b) => sights[a]!.length - sights[b]!.length)[0] }
  const move = (i: Item, from: number, calls: Call[] = []): Finding['fix'] => { const to = roomier(i, from); return to === undefined ? undefined : { label: `${i.title}搬到第 ${to + 1} 天`, calls: [...calls, { name: 'item.move', input: { id: i.id, day: t.plan[to]!.id } }] } }
  const put = (f: Omit<Finding, 'fix'>, fix?: Finding['fix']) => out.push({ ...f, ...(fix ? { fix } : {}) })
  t.plan.forEach((d, n) => {
    const list = sights[n]!, moved = new Set<string>(), taken: number[] = []
    const go = n < t.days - 1 ? moveOn(t, n) : null
    if (go && d.kind !== 'move' && !d.items.some((i) => isLogi(i.title) && !/休息|午睡|明天|早餐|回房/.test(i.title))) { const at = free(d, 540); put({ id: `go:${d.id}`, day: n, kind: 'go', text: `這天要從${go.from.name}到${go.to.name}，還沒排移動` }, at ? { label: `${at} 加「搭車到${go.to.name}」`, calls: [{ name: 'item.add', input: { day: d.id, time: at, title: `搭車到${go.to.name}` } }] } : undefined) }
    for (const i of list) {
      const s = spotOf(t, i)
      if (!inTown(s, n)) { moved.add(i.id); put({ id: `town:${i.id}`, day: n, kind: 'town', text: `${s!.name}在${t.stops[spotStop(t, s!)!]!.name}，這天人在${t.stops[stopOn(t, n)]!.name}` }, i.fixed ? undefined : move(i, n)); continue }
      if (open(s, n)) continue
      moved.add(i.id)
      // 整天對調：那天的重點也要有開，兩天都沒有訂好的事
      const swap = t.plan.findIndex((x, k) => k !== n && x.kind === d.kind && d.kind !== 'move' && stopOn(t, k) === stopOn(t, n) && ![...d.items, ...x.items].some((y) => y.fixed) && list.every((y) => open(spotOf(t, y), k)) && sights[k]!.every((y) => open(spotOf(t, y), n)))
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
    if (!d.items.some((i) => isMeal(i.title) && mins(i.time) >= 660 && mins(i.time) <= 840)) { const at = free(d, 720); put({ id: `meal:${d.id}`, day: n, kind: 'meal', text: '沒有留吃午餐的時間' }, at && mins(at) <= 840 ? { label: `${at} 加午餐`, calls: [{ name: 'item.add', input: { day: d.id, time: at, title: '午餐' } }] } : undefined) }
    if (nap && !d.items.some((i) => /休息|午睡/.test(i.title))) { const at = free(d, 840); put({ id: `rest:${d.id}`, day: n, kind: 'rest', text: '小孩沒有午睡時間' }, at && mins(at) <= 960 ? { label: `${at} 加休息`, calls: [{ name: 'item.add', input: { day: d.id, time: at, title: '休息、午睡' } }] } : undefined) }
    const main = list[0]!, s = spotOf(t, main), dry = t.spots.find((x) => x.rain && x !== s && !d.items.some((i) => spotOf(t, i) === x) && spotStop(t, x) === stopOn(t, n) && open(x, n) && (!x.at || !s?.at || kmApart(x.at, s.at) <= 30))
    if (!main.backup && !s?.rain && dry) put({ id: `rain:${d.id}`, day: n, kind: 'rain', text: `${main.title}下雨沒有備案` }, { label: `備案放${dry.name}`, calls: [{ name: 'item.update', input: { id: main.id, backup: dry.name } }] })
  })
  // 有長輩小孩還幾乎每天都滿：把一個地方搬到還空著的那天；搬不了就少去一個，留在想去的清單。改了一定真的變少，不然就讓人自己決定
  const over = slow ? overBy(t.plan, t.spots) : 0
  if (over > 0) {
    const wanted = (i: Item) => t.hopes.some((h) => h.level === 'must' && !h.done && (spotOf(t, i)?.from === h.id || i.title.includes(h.text) || h.text.includes(i.title))), used = new Set<number>()
    const ease = t.plan.flatMap((d, n) => {
      const list = sights[n]!, i = [...list].reverse().find((x) => !x.fixed), s = i && spotOf(t, i)
      if (d.kind === 'move' || list.length !== 2 || !i) return []
      const to = t.plan.findIndex((x, k) => k !== n && !used.has(k) && x.kind !== 'move' && !sightsIn(t.spots, x) && here(s, k, n) && inTown(s, k) && open(s, k))
      if (to >= 0) { used.add(to); return [{ n, less: 0.2, label: `${i.title}搬到第 ${to + 1} 天`, calls: [{ name: 'item.move', input: { id: i.id, day: t.plan[to]!.id } }] as Call[] }] }
      return s && !wanted(i) ? [{ n, less: 0.6, label: `第 ${n + 1} 天少去${i.title}，留在想去的清單`, calls: [{ name: 'item.remove', input: { id: i.id } }] as Call[] }] : []
    }).sort((a, b) => a.less - b.less)
    // 先用搬的，不夠才少去；用最少的改動
    const use: typeof ease = []; for (const x of ease) if (use.reduce((a, y) => a + y.less, 0) < over - 1e-9) use.push(x)
    const enough = use.reduce((a, y) => a + y.less, 0) >= over - 1e-9
    const full = t.plan.findIndex((d, n) => d.kind !== 'move' && sights[n]!.length > 1)
    if (full >= 0) out.unshift({ id: 'full', day: use[0]?.n ?? full, kind: 'full', text: '幾乎每天都排滿，長輩小孩會累', ...(enough ? { fix: { label: use.map((x) => x.label).join('、'), calls: use.flatMap((x) => x.calls) } } : {}) })
  }
  for (const k of bareStops(t)) put({ id: `none:${t.stops[k]!.id}`, day: t.plan.findIndex((d, n) => stopOn(t, n) === k && d.kind !== 'move'), kind: 'none', text: `${t.stops[k]!.name}還沒有景點` })
  return out
}
/** 有整天待在那裡、卻一個景點都沒有的那幾站。 */
export const bareStops = (t: Trip): number[] => t.stops.map((_, k) => k).filter((k) => { const days = t.plan.filter((d, n) => d.kind !== 'move' && stopOn(t, n) === k); return days.length > 0 && !days.some((d) => sightsIn(t.spots, d)) && !t.spots.some((s) => spotStop(t, s) === k) })
/** 還看不出來的事，要說清楚。 */
export const reviewGaps = (t: Trip): string[] => { const used = t.spots.filter((s) => t.plan.some((d) => d.items.some((i) => i.title.includes(s.name)))); return [used.some((s) => !s.closed) || !used.length ? '公休' : '', used.some((s) => !s.at) || !used.length ? '遠近' : '', !t.start ? '星期幾' : '', t.stops.length > 1 && used.some((s) => spotStop(t, s) === null) ? '在哪一站' : ''].filter(Boolean) }
/** 還在開發的分支從這裡拿，留著相容。 */
export { kmApart } from './legs'
