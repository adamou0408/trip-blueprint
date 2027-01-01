import v1 from '../data/template.v1.json'
import v2 from '../data/template.v2.json'
import type { StationId, Trip } from './types'

/** must：漏了就走不成，要勾才能過關；其他只提醒。第一版範本沒有分，全部都要勾。 */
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
/** 規劃的七站；後兩站「旅途中」和「分享」有自己的畫面。 */
export const OPEN_STATIONS = STATIONS.slice(0, 7)

export function checksFor(trip: Trip, station: StationId): (TemplateCheck & { group?: string })[] {
  const t = templateOf(trip.template)
  return [
    ...(t.stations.find((s) => s.id === station)?.checks ?? []),
    ...t.groups.filter((g) => trip.groups.includes(g.id))
      .flatMap((g) => g.checks.filter((c) => c.station === station).map((c) => ({ ...c, group: g.id }))),
  ]
}
/** 每件事自己的出發前檢查，都集中在「出門前確認」。 */
export function prepChecks(trip: Trip) {
  return trip.plan.flatMap((d, day) => d.items.flatMap((i) => i.prep.map((text, n) => ({ id: `${i.id}.p${n}`, text, day, item: i.title }))))
}
/** 還沒勾、漏了就走不成的事。 */
export const mustOpen = (trip: Trip, station: StationId) => (trip.template === 1 ? openChecks(trip, station) : checksFor(trip, station).filter((c) => c.must && !trip.checks[c.id]))
export function openChecks(trip: Trip, station: StationId) {
  const all = [...checksFor(trip, station), ...(station === 'ready' ? prepChecks(trip) : [])]
  return all.filter((c) => !trip.checks[c.id])
}
