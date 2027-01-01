import v1 from '../data/template.v1.json'
import type { StationId, Trip } from './types'

export interface TemplateCheck { id: string; text: string }
export interface Template {
  version: number
  stations: { id: StationId; name: string; checks: TemplateCheck[] }[]
  groups: { id: string; name: string; checks: (TemplateCheck & { station: StationId })[] }[]
}
const templates: Record<number, Template> = { 1: v1 as Template }
export const LATEST_TEMPLATE = 1

/** 進行中的旅行一直使用建立時的範本版本。 */
export function templateOf(version: number): Template {
  const t = templates[version]
  if (!t) throw new Error(`找不到第 ${version} 版範本`)
  return t
}
export const STATIONS = v1.stations.map((s) => s.id as StationId)
/** 第一輪做到「出門前確認」，後兩站在第四輪開放。 */
export const OPEN_STATIONS = STATIONS.slice(0, 7)

export function checksFor(trip: Trip, station: StationId): (TemplateCheck & { group?: string })[] {
  const t = templateOf(trip.template)
  return [
    ...(t.stations.find((s) => s.id === station)?.checks ?? []),
    ...t.groups.filter((g) => trip.groups.includes(g.id))
      .flatMap((g) => g.checks.filter((c) => c.station === station).map((c) => ({ id: c.id, text: c.text, group: g.id }))),
  ]
}
/** 每件事自己的出發前檢查，都集中在「出門前確認」。 */
export function prepChecks(trip: Trip) {
  return trip.plan.flatMap((d, day) => d.items.flatMap((i) => i.prep.map((text, n) => ({ id: `${i.id}.p${n}`, text, day, item: i.title }))))
}
export function openChecks(trip: Trip, station: StationId) {
  const all = [...checksFor(trip, station), ...(station === 'ready' ? prepChecks(trip) : [])]
  return all.filter((c) => !trip.checks[c.id])
}
