import { monthOf } from './wishes'
import type { Trip } from './types'

/** 每一次都要全部看過的移動方式。 */
export const RIDES = [['walk', '走路'], ['bike', '自行車'], ['metro', '地鐵'], ['bus', '公車'], ['train', '火車'], ['taxi', '計程車或叫車'], ['charter', '包車'], ['rent', '租車自己開']] as const
export type Ride = (typeof RIDES)[number][0]
/** 有沒有人說要開車。 */
export const drivers = (t: Pick<Trip, 'members' | 'groups'>) => t.groups.includes('drive') || t.members.some((m) => m.duties?.includes('drive'))
/**
 * 每一站當地怎麼移動。站和站之間接在 book.ts 的那一段上，選了走 offer.add，不在這裡另列一份。
 * 人、需求、誰開車、月份、地點變了，推薦就要重看。
 */
export function rideTopics(t: Trip) {
  const who = t.members.map((m) => `${m.age[0]}${[...m.needs].sort().join('/')}`).sort().join(',')
  return t.stops.map((s) => ({ id: `ride:${s.id}`, title: `${s.name}當地`, mark: [who, monthOf(t) ?? '', s.place, s.name, drivers(t) ? 'drive' : ''].join('|') }))
}
