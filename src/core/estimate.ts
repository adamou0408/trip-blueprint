import { PLACES, placeOf, type Place } from './places'
import { WISH_WORD } from './words'
import type { Age, CostKey, Member, Range, Trip, Wish } from './types'

const FARE_SPREAD = 1.9
const KID = 0.6
/** 當地花費怎麼拆：假設，只用在還沒查價之前。 */
const SHARE: [CostKey, number][] = [['stay', 0.45], ['food', 0.3], ['ticket', 0.15], ['other', 0.1]]
const round = (n: number) => Math.round(n / 1000) * 1000

export const countAges = (members: Member[]) =>
  members.reduce((n, m) => ({ ...n, [m.age]: n[m.age] + 1 }), { adult: 0, elder: 0, kid: 0 } as Record<Age, number>)

/** 各項花費區間。缺資料時回傳 null，不補猜的數字。 */
export function estimate(legs: { place: string; days: number }[], members: Member[]): Partial<Record<CostKey, Range>> | null {
  const c = countAges(members)
  const people = c.adult + c.elder + c.kid
  const weight = c.adult + c.elder + c.kid * KID
  const first = legs[0]
  if (!first || !people) return null
  const fare = placeOf(first.place).fare
  if (fare === null) return null
  let low = 0, high = 0
  for (const leg of legs) {
    const daily = placeOf(leg.place).daily
    if (!daily) return null
    low += daily[0] * leg.days * weight
    high += daily[1] * leg.days * weight
  }
  const out: Partial<Record<CostKey, Range>> = {}
  if (fare) out.move = [round(fare * people), round(fare * FARE_SPREAD * people)]
  // 國內沒有機票，車資從當地花費裡分出來
  const share: [CostKey, number][] = fare ? SHARE : [['move', 0.2], ['stay', 0.4], ['food', 0.25], ['ticket', 0.1], ['other', 0.05]]
  for (const [k, s] of share) out[k] = [Math.round((low * s) / 100) * 100, Math.round((high * s) / 100) * 100]
  return out
}
export const sum = (rs: (Range | undefined)[]): Range =>
  rs.reduce<Range>((a, r) => (r ? [a[0] + r[0], a[1] + r[1]] : a), [0, 0])

/** 第一段多算抵達那天，其餘每晚算一天。 */
export const legsOf = (trip: Pick<Trip, 'stops'>) =>
  trip.stops.map((s, i) => ({ place: s.place, days: s.nights + (i ? 0 : 1) }))

export interface Candidate { place: Place; range: Range | null; score: number; good: string[]; warn: string[] }

/** 同一把尺比較所有地方。橙色警示不會自動進前三名。 */
export function compare(members: Member[], days: number, wishes: Wish[], budget: number | null): Candidate[] {
  const c = countAges(members)
  const care = c.elder + c.kid > 0
  return PLACES.map((place) => {
    const good: string[] = [], warn: string[] = []
    const est = estimate([{ place: place.id, days }], members)
    const range = est && sum(Object.values(est))
    let score = 0
    if (days >= place.minDays) { score += 3; good.push('天數夠') } else warn.push('天數太短')
    // 選越多，每一種的份量越小，不會因為選得多就蓋過天數和預算
    const has = (l: Wish[]) => wishes.filter((w) => l.includes(w)), word = (l: Wish[]) => l.map((w) => WISH_WORD[w]).join('、')
    const best = has(place.best), also = has(place.also), none = wishes.filter((w) => !best.includes(w) && !also.includes(w))
    if (wishes.length) score += (best.length * 2 + also.length) / wishes.length
    if (best.length) good.push(`很適合${word(best)}`)
    if (also.length) good.push(`也有${word(also)}`)
    if (none.length) warn.push(`${word(none)}不是首選`)
    if (budget && range) {
      if (budget < range[0]) { score -= 3; warn.push('超出預算') } else good.push('預算可行')
    }
    if (care && place.far) { score -= 1; warn.push(place.far) }
    if (place.safety === 'orange') { score -= 9; warn.push('橙色警示') }
    if (place.safety === 'yellow') warn.push('黃色警示')
    return { place, range, score, good, warn }
  }).sort((a, b) => b.score - a.score || fit(a.place, days) - fit(b.place, days))
}
const fit = (p: Place, days: number) => Math.abs(days - p.minDays)
