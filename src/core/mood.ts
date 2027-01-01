import { whereIs } from './cities'
import { FESTIVALS, festivalOf, type Festival, type Look } from './festivals'
import { placeOf, type Place } from './places'
import type { Stop, Trip } from './types'

/** 沒碰上節慶時，只換季節的天色，不畫雪、不畫花，免得像是保證看得到。 */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
export type Mood = Look | Season
export interface Feel { kind: Place['scene']; look?: Mood | undefined }

/** 靠近赤道沒有四季，就用當地原本的樣子。現在的地方都在北半球。 */
export function seasonOf(s: Pick<Stop, 'place' | 'name'> & { at?: [number, number] }, month: number | null): Season | undefined {
  if (!month || Math.abs(whereIs(s)[0]) < 21.5) return undefined
  return month < 3 || month === 12 ? 'winter' : month < 6 ? 'spring' : month < 9 ? 'summer' : 'autumn'
}
/** 同一個國家裡明顯是海島的地方，畫海比畫寺院像。 */
const SEA = /沖繩|那霸|石垣|宮古|濟州|澎湖|夏威夷|西西里/
const sceneOf = (s: Pick<Stop, 'place' | 'name'>) => (SEA.test(s.name) ? 'sea' : placeOf(s.place).scene)
function feel(stops: Pick<Stop, 'place' | 'name'>[], fest: Festival | null | undefined, month: number | null): Feel {
  // 碰上節慶就畫節慶那個地方；不然畫中間那一站
  const s = stops[Math.floor((stops.length - 1) / 2)]
  if (!s) return { kind: 'sea' }
  return fest ? { kind: placeOf(fest.place).scene, look: fest.look } : { kind: sceneOf(s), look: seasonOf(s, month) }
}
export const monthOf = (t: Pick<Trip, 'start' | 'month'>) => (t.start ? +t.start.slice(5, 7) : t.month)
/** 一趟旅行的畫面：看去哪裡、什麼時候去。 */
export const moodOf = (t: Trip): Feel => feel(t.stops, festivalOf(t), monthOf(t))
/** 分享版沒有日期，只知道幾月和碰上哪個節慶。 */
export const moodOfShared = (x: { stops: Pick<Stop, 'place' | 'name'>[]; month?: number | null; fest?: string }): Feel => feel(x.stops, FESTIVALS.find((f) => f.id === x.fest), x.month ?? null)
