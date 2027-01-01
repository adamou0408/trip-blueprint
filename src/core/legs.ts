import { whereIs } from './cities'
import type { Spot, Stop, Trip } from './types'

/** 兩點直線幾公里；路程一定更長。 */
export function kmApart(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180, h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}
type Way = Pick<Trip, 'stops'>
/** 第 n 天（0 開始）晚上住在第幾站；最後一天算在最後一站。沒住的站不算。 */
export function stopOn(t: Way, n: number): number {
  let sum = 0, last = 0
  for (const [i, s] of t.stops.entries()) { if (!s.nights) continue; last = i; sum += s.nights; if (n < sum) return i }
  return last
}
/** 這天早上在哪一站醒來、晚上住哪一站；不一樣就是換地方的日子。 */
export const moveOn = (t: Way, n: number): { from: Stop; to: Stop } | null => { const a = n > 0 ? stopOn(t, n - 1) : 0, b = stopOn(t, n); return a === b ? null : { from: t.stops[a]!, to: t.stops[b]! } }
/** 這個地方在哪一站：自己寫的、有位置的、名字看得出來的；看不出來是 null，不猜。 */
export function spotStop(t: Way, s: Pick<Spot, 'name' | 'near' | 'at'>): number | null {
  if (t.stops.length < 2) return 0
  const said = t.stops.findIndex((x) => x.name === s.near)
  if (said >= 0) return said
  if (s.at) { const km = t.stops.map((x) => kmApart(s.at!, whereIs(x))), i = km.indexOf(Math.min(...km)); return km[i]! <= 120 ? i : null }
  const named = t.stops.findIndex((x) => s.name.includes(x.name))
  return named >= 0 ? named : null
}
