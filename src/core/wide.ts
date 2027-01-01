import { findCity, isWholeCountry, whereIs } from './cities'
import type { Festival } from './festivals'
import { kmApart } from './legs'
import { AT, placeOf } from './places'
import type { Stop } from './types'

type Way = { stops?: Stop[] | undefined }
/** 國家資料多半是查主要城市；離那裡五百公里以上，天氣、交通和物價就不能直接套用。 */
const FAR = 500
export const farOff = (s: Stop): boolean => !isWholeCountry(s) && !!AT[s.place] && kmApart(whereIs(s), AT[s.place]!) > FAR
/** 這個國家只去離主要城市很遠的地方，就回那一站；有一站靠近就照用。 */
export function onlyFar(t: Way, place: string): Stop | null {
  const here = (t.stops ?? []).filter((s) => s.place === place)
  return here.length && here.every(farOff) ? here[0]! : null
}
/** 選了城市，就只算那附近的節慶；只寫國家的還是看整國。 */
export function festivalNear(f: Festival, t: Way): boolean {
  const here = (t.stops ?? []).filter((s) => s.place === f.place), at = findCity(f.near[0]!).find((c) => c.place === f.place)?.at
  return !here.length || here.some((s) => isWholeCountry(s) || f.near.some((n) => s.name.includes(n)) || (!!at && kmApart(whereIs(s), at) <= 150))
}
/** 花費借用整國資料的那幾站，要說出來。 */
export const borrowed = (t: Way): string => {
  const far = (t.stops ?? []).filter((s) => s.place !== 'taiwan' && farOff(s))
  return far.length ? `${[...new Set(far.map((s) => s.name))].join('、')}用的是${[...new Set(far.map((s) => placeOf(s.place).name))].join('、')}整體的花費，當地可能不一樣` : ''
}
