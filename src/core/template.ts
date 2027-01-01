import v1 from '../data/template.v1.json'
import v2 from '../data/template.v2.json'
import type { StationId, Trip } from './types'

/** must：漏了就走不成，出門前確認時要勾；其他只提醒。第一版範本沒有分，照第二版分。 */
export interface TemplateCheck { id: string; text: string; must?: boolean }
export interface Template {
  version: number
  stations: { id: StationId; name: string; checks: TemplateCheck[] }[]
  groups: { id: string; name: string; checks: (TemplateCheck & { station: StationId })[] }[]
}
const templates: Record<number, Template> = { 1: v1 as Template, 2: v2 as Template }
export const LATEST_TEMPLATE = 2

/** 進行中的旅行一直使用建立時的範本版本。 */
export function templateOf(version: number): Template {
  const t = templates[version]
  if (!t) throw new Error(`找不到第 ${version} 版範本`)
  return t
}
export const STATIONS = v1.stations.map((s) => s.id as StationId)
/** 規劃的六步；「日期與路線」併進「去哪裡」，以前的紀錄還留著。後兩站「旅途中」和「分享」有自己的畫面。 */
export const OPEN_STATIONS: StationId[] = STATIONS.slice(0, 7).filter((s) => s !== 'route')
/** 以前叫「挑國家」和「日期與路線」，現在是同一步。 */
export const stationName = (version: number, id: StationId) => (id === 'pick' || id === 'route' ? '去哪裡' : templateOf(version).stations.find((s) => s.id === id)!.name)

export function checksFor(trip: Trip, station: StationId): (TemplateCheck & { group?: string })[] {
  const t = templateOf(trip.template)
  const here = (s: StationId) => s === station || (station === 'pick' && s === 'route')
  return [
    ...t.stations.filter((s) => here(s.id)).flatMap((s) => s.checks),
    ...t.groups.filter((g) => trip.groups.includes(g.id))
      .flatMap((g) => g.checks.filter((c) => here(c.station)).map((c) => ({ ...c, group: g.id }))),
  ]
}
/** 每件事自己的出發前檢查，都集中在「出門前確認」。 */
export function prepChecks(trip: Trip) {
  return trip.plan.flatMap((d, day) => d.items.flatMap((i) => i.prep.map((text, n) => ({ id: `${i.id}.p${n}`, text, day, item: i.title }))))
}
const MUST = new Set([...v2.stations.flatMap((s) => s.checks), ...v2.groups.flatMap((g) => g.checks)].filter((c) => (c as TemplateCheck).must).map((c) => c.id))
export const isMust = (c: { id: string }) => MUST.has(c.id)
/** 還沒勾、漏了就走不成的事。 */
export const mustOpen = (trip: Trip, station: StationId) => checksFor(trip, station).filter((c) => isMust(c) && !trip.checks[c.id])
/** 出發前幾天要做好：判斷，不是查來的；訂票當下就要看的另外寫。 */
const DUE: Record<string, [number, string]> = { 'abroad.1': [60, '出發前兩個月'], 'abroad.2': [30, '出發前一個月'], 'abroad.3': [0, '訂機票的時候'], 'book.1': [0, '訂好的當天'], 'drive.2': [30, '出發前一個月'], 'care.4': [1, '出發前一天'] }
export function dueOf(trip: Trip, id: string): string {
  const d = DUE[id]
  if (!d) return ''
  if (!trip.start || !d[0]) return d[1]
  const at = new Date(`${trip.start}T00:00:00Z`); at.setUTCDate(at.getUTCDate() - d[0])
  return `${at.getUTCMonth() + 1}/${at.getUTCDate()} 前（${d[1]}）`
}
/** 這一步現在用得上的一句話；不用勾，也不擋。用不上就沒有。 */
export function tipOf(t: Trip, s: StationId): string | null {
  const abroad = t.stops.some((x) => x.place !== 'taiwan')
  if (s === 'needs' && abroad) return '要出國，先看一眼每個人的護照哪天到期'
  if (s === 'pick' && t.start && t.members.length > 1) return '先問大家這幾天能不能請假'
  if (s === 'book' && Object.values(t.costs).some((c) => c?.status === 'booked') && !t.deadlines.length) return '訂好了，記下免費取消到哪一天'
  if (s === 'sights' && t.spots.length > 1 && !t.spots.some((x) => x.rain)) return '加一個下雨也能去的'
  if (s === 'daily' && (t.plan[0]?.items.length ?? 0) > 4) return '抵達那天排鬆一點'
  return null
}
export function openChecks(trip: Trip, station: StationId) {
  const all = [...checksFor(trip, station), ...(station === 'ready' ? prepChecks(trip) : [])]
  return all.filter((c) => !trip.checks[c.id])
}
