import { findCity } from './cities'
import { AT, placeOf } from './places'
import type { Stop } from './types'

export type Base = 'world' | 'asia' | 'europe'
/** 和 worldmap.ts 一樣：一度幾格，經度從西經 30 度算起。 */
const K: Record<Base, number> = { world: 1, asia: 5, europe: 8 }
const BOX: Record<Base, [number, number, number, number]> = { asia: [91, -5, 149, 45], europe: [-9, 35.5, 29, 56], world: [-29, -46, 329, 76] }
const X = (lon: number) => (((lon + 30) % 360) + 360) % 360
export const MAP_W = 340, MAP_H = 190
export interface Dot { x: number; y: number; n: string; name: string; /** 字放左邊還是右邊 */ left: boolean; /** 字的高度，太近會錯開 */ ty: number }
export interface RouteMap { base: Base; /** 陸地輪廓要怎麼縮放 */ transform: string; scale: number; dots: Dot[]; /** 一段一段的線；中間有標不出來的站就斷開 */ legs: [[number, number], [number, number]][]; /** 從台灣飛過去 */ home: [number, number] | null; /** 標不出城市時只寫國家 */ area: string }
/** 找得到位置的城市才畫點；找不到就不點，不猜。 */
export const located = (s: Pick<Stop, 'place' | 'name'>): [number, number] | null => findCity(s.name).find((c) => c.place === s.place)?.at ?? null
export function routeMap(stops: Pick<Stop, 'place' | 'name'>[]): RouteMap | null {
  if (!stops.length) return null
  const at = stops.map((s, i) => ({ s, n: String(i + 1), p: located(s) })).filter((x): x is typeof x & { p: [number, number] } => !!x.p)
  const abroad = stops.some((s) => s.place !== 'taiwan'), spread = at.length ? Math.max(...at.map((a) => Math.hypot(a.p[0] - at[0]!.p[0], a.p[1] - at[0]!.p[1]))) : 0
  // 國外只去一個城市：連台灣一起畫，才看得出多遠
  const taipei = AT.taiwan!, withHome = abroad && at.length > 0 && spread < 1
  const shown: [number, number][] = at.length ? [...at.map((a) => a.p), ...(withHome ? [taipei] : [])] : [stops[0]!.place === 'taiwan' ? [23.7, 121] : AT[stops[0]!.place]!]
  const inside = (b: Base) => shown.every(([la, lo]) => X(lo) >= X(BOX[b][0]) && X(lo) <= X(BOX[b][2]) && la >= BOX[b][1] && la <= BOX[b][3])
  const base = (['asia', 'europe', 'world'] as const).find(inside) ?? 'world', k = K[base]
  const xs = shown.map(([, lo]) => X(lo) * k), ys = shown.map(([la]) => (90 - la) * k)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const scale = Math.min((MAP_W - 190) / Math.max(x1 - x0, 1e-6), (MAP_H - 80) / Math.max(y1 - y0, 1e-6), MAP_H / (4.5 * k))
  const dx = MAP_W / 2 - ((x0 + x1) / 2) * scale, dy = MAP_H / 2 - ((y0 + y1) / 2) * scale
  const xy = ([la, lo]: [number, number]): [number, number] => [X(lo) * k * scale + dx, (90 - la) * k * scale + dy]
  const line = at.map((a) => xy(a.p)), legs = at.flatMap((a, i): [[number, number], [number, number]][] => (i && +a.n === +at[i - 1]!.n + 1 ? [[line[i - 1]!, line[i]!]] : [])), dots: Dot[] = []
  at.forEach((a, i) => {
    const [x, y] = line[i]!, same = dots.find((d) => d.name === a.s.name)
    if (same) { same.n += `·${a.n}`; return }
    dots.push({ x, y, n: a.n, name: a.s.name, left: at.length > 1 && x < MAP_W / 2 - 1, ty: y })
  })
  // 字太近就往下錯開
  for (const side of [true, false]) { const g = dots.filter((d) => d.left === side).sort((a, b) => a.y - b.y); g.forEach((d, i) => { const up = g[i - 1]; if (up && d.ty - up.ty < 24) d.ty = up.ty + 24 }) }
  return { base, transform: `translate(${dx} ${dy}) scale(${scale})`, scale, dots, legs, home: withHome ? xy(taipei) : null, area: at.length ? '' : placeOf(stops[0]!.place).name }
}
