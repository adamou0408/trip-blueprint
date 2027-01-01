import { flagsOf, type CareTrip, type Flag } from './cares'
import { PLACES, placeOf, type Place } from './places'
import { monthOf, wishFit, type WishFit } from './wishes'
import type { Age, CareSet, CostKey, Member, Range, Trip } from './types'

const FARE_SPREAD = 1.9
const KID = 0.6
/** 當地花費怎麼拆：假設，只用在還沒查價之前。 */
const SHARE: [CostKey, number][] = [['stay', 0.45], ['food', 0.3], ['ticket', 0.15], ['other', 0.1]]
const round = (n: number) => Math.round(n / 1000) * 1000

export const countAges = (members: Member[]) =>
  members.reduce((n, m) => ({ ...n, [m.age]: n[m.age] + 1 }), { adult: 0, elder: 0, kid: 0 } as Record<Age, number>)

/** 小孩算幾成：機票先算全票，其他算六成。都是假設，人可以改。 */
export const kidShareOf = (k: CostKey, set: Trip['kidShare'] = {}, flying = true) => set[k] ?? (k === 'move' && flying ? 1 : KID)
/** 同一筆錢分到每個大人、每個小孩是多少。 */
export function perHead(r: Range, members: Member[], share: number): { adult: Range; kid: Range | null } {
  const c = countAges(members), w = Math.max(1e-9, c.adult + c.elder + c.kid * share)
  const adult: Range = [r[0] / w, r[1] / w]
  return { adult, kid: c.kid ? [adult[0] * share, adult[1] * share] : null }
}
/** 各項花費區間。缺資料時回傳 null，不補猜的數字。衣物沒有資料，所以不估。 */
export function estimate(legs: { place: string; days: number }[], members: Member[], kidShare: Trip['kidShare'] = {}): Partial<Record<CostKey, Range>> | null {
  const c = countAges(members)
  const first = legs[0]
  if (!first || !members.length) return null
  // 跑好幾國時，用最遠那一國的來回票估；國和國之間的票另外查
  const fares = legs.map((l) => placeOf(l.place).fare)
  if (fares.some((f) => f === null)) return null
  const fare = Math.max(...(fares as number[]))
  let low = 0, high = 0
  for (const leg of legs) {
    const daily = placeOf(leg.place).daily
    if (!daily) return null
    low += daily[0] * leg.days
    high += daily[1] * leg.days
  }
  const heads = (k: CostKey) => c.adult + c.elder + c.kid * kidShareOf(k, kidShare, fare > 0)
  const out: Partial<Record<CostKey, Range>> = {}
  if (fare) out.move = [round(fare * heads('move')), round(fare * FARE_SPREAD * heads('move'))]
  // 國內沒有機票，車資從當地花費裡分出來
  const share: [CostKey, number][] = fare ? SHARE : [['move', 0.2], ['stay', 0.4], ['food', 0.25], ['ticket', 0.1], ['other', 0.05]]
  for (const [k, s] of share) out[k] = [Math.round((low * s * heads(k)) / 100) * 100, Math.round((high * s * heads(k)) / 100) * 100]
  return out
}
export const sum = (rs: (Range | undefined)[]): Range =>
  rs.reduce<Range>((a, r) => (r ? [a[0] + r[0], a[1] + r[1]] : a), [0, 0])

/** 第一段多算抵達那天，其餘每晚算一天。 */
export const legsOf = (trip: Pick<Trip, 'stops'>) =>
  trip.stops.map((s, i) => ({ place: s.place, days: s.nights + (i ? 0 : 1) }))

export type Parts = Partial<Record<CostKey, Range>>
export interface Candidate {
  place: Place; range: Range | null; /** 食衣住行各多少 */ parts: Parts | null; score: number
  good: string[]; warn: string[]
  /** 這趟在這裡要注意的事 */
  flags: Flag[]
  /** 比較貴不貴用的：出國最省的那個要多少 */
  cheapest: number
  /** ok 沒有要特別注意的；mid 有；bad 官方橙色警示，不管怎麼設都要看到 */
  tone: 'ok' | 'mid' | 'bad'
  /** 每個最想要的，這裡有沒有 */
  fits: WishFit[]
  /** all 全部符合；some 少一兩樣；none 這次不適合 */
  match: 'all' | 'some' | 'none'
  /** 飛太久，超過這次的上限 */
  out: boolean
}
type Ask = Pick<Trip, 'maxHours' | 'kidShare'> & CareTrip

/** 同一把尺比較所有地方。排序是建議，警示照在意的事亮。 */
const strong = (list: { state: string }[]) => list.filter((f) => f.state !== 'soft').length
export function compare(t: Ask, set: CareSet = {}): Candidate[] {
  const family = t.members.some((m) => m.age !== 'adult')
  const costs = PLACES.map((p) => { const e = estimate([{ place: p.id, days: t.days }], t.members, t.kidShare); return e && sum(Object.values(e)) })
  const cheapest = Math.min(...costs.flatMap((r, i) => (r && PLACES[i]!.id !== 'taiwan' ? [r[0]] : [])))
  // 每個地方都有幾件要注意的；比一般多的才亮黃燈，不然全部都亮等於沒亮
  const usual = PLACES.map((p, i) => strong(flagsOf(p, set, { t, range: costs[i]!, cheapest }))).sort((a, b) => a - b)[PLACES.length >> 1]!
  return PLACES.map((place, i) => {
    const good: string[] = [], warn: string[] = []
    const parts = estimate([{ place: place.id, days: t.days }], t.members, t.kidShare), range = costs[i]!
    const flags = flagsOf(place, set, { t, range, cheapest }), lit = strong(flags)
    const out = t.maxHours !== null && !!place.hours && place.hours[0] > t.maxHours
    // 要注意的事只拿來微調，不會蓋過天數和預算
    let score = -Math.min(3, lit) * 0.5
    if (t.days >= place.minDays) { score += 3; good.push('天數夠') }
    // 選越多，每一種的份量越小，不會因為選得多就蓋過天數和預算
    const fits = t.wishes.map((w) => wishFit(place, w, monthOf(t))), miss = fits.filter((f) => !f.ok)
    if (fits.length) score += fits.reduce((n, f) => n + (f.ok ? (place.best.includes(f.wish) ? 2 : 1) : 0), 0) / fits.length
    good.push(...fits.filter((f) => f.ok).map((f) => f.text))
    warn.push(...miss.map((f) => f.text))
    if (t.cap && range) { if (t.cap < range[0]) score -= 3; else good.push('預算可行') }
    if (family && place.far) score -= 1
    if (place.safety === 'orange') { score -= 9; warn.push('橙色警示') }
    if (out) { score -= 20; warn.push(`飛超過 ${t.maxHours} 小時`) }
    const match = out || (fits.length > 0 && miss.length === fits.length) ? 'none' as const : miss.length ? 'some' as const : 'all' as const
    return { place, range, parts, cheapest, score, good, warn, flags, out, fits, match, tone: place.safety === 'orange' ? 'bad' as const : lit > usual ? 'mid' as const : 'ok' as const }
  }).sort((a, b) => RANK[a.match] - RANK[b.match] || a.fits.filter((f) => !f.ok).length - b.fits.filter((f) => !f.ok).length || b.score - a.score || fit(a.place, t.days) - fit(b.place, t.days))
}
/** 全部都符合的有幾個；一個都沒有時，拿掉哪一樣就會有。 */
export function relax(t: Ask, set: CareSet = {}): { wish?: Ask['wishes'][number]; n: number }[] {
  const all = (x: Ask) => compare(x, set).filter((c) => c.match === 'all').length
  if (all(t)) return []
  return [...t.wishes.map((w) => ({ wish: w, n: all({ ...t, wishes: t.wishes.filter((x) => x !== w) }) })), ...(t.maxHours !== null ? [{ n: all({ ...t, maxHours: null }) }] : [])].filter((x) => x.n).sort((a, b) => b.n - a.n)
}
const RANK = { all: 0, some: 1, none: 2 }
const fit = (p: Place, days: number) => Math.abs(days - p.minDays)
