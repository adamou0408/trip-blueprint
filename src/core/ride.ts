import data from '../data/rides.json'
import { recommend, type Board, type Mark, type Scored } from './best'
import { climateOf, look } from './cares'
import { farOff } from './wide'
import { findCity, whereIs } from './cities'
import { placeOf } from './places'
import { kmApart } from './review'
import { monthOf } from './wishes'
import type { Range, Source, Stop, Trip } from './types'

/** 每一次都要全部看過的移動方式。 */
export const RIDES = [['walk', '走路'], ['bike', '自行車'], ['metro', '地鐵'], ['bus', '公車'], ['train', '火車'], ['taxi', '計程車或叫車'], ['charter', '包車'], ['rent', '租車自己開']] as const
/** 站和站之間多一種。 */
export const LEG_RIDES = [...RIDES, ['fly', '飛機或船']] as const
export type Ride = (typeof LEG_RIDES)[number][0]
export const RIDE_NAME = Object.fromEntries(LEG_RIDES) as Record<Ride, string>
export const RIDE_ICON: Record<Ride, string> = { walk: 'walk', bike: 'bike', metro: 'metro', bus: 'move', train: 'train', taxi: 'taxi', charter: 'van', rent: 'drive', fly: 'plane' }
/** 到了現場再搭就好，不用先訂。 */
export const ON_SPOT: readonly string[] = ['walk', 'metro', 'taxi']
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

const from = (x: { title: string; url: string }): Source => ({ title: x.title, url: x.url, checkedAt: data.checkedAt })
const cityOf = (s: Pick<Stop, 'place' | 'name'>) => findCity(s.name).find((c) => c.place === s.place)?.name ?? null
const has = (list: string[], city: string | null) => !!city && list.includes(city)
interface Licence { ok: boolean; text: string; title?: string; url?: string; thb?: boolean }
const licenceOf = (place: string) => (data.licence as Record<string, Licence>)[place === 'dolomites' ? 'italy' : place] ?? null
/** 駕照這一件：查到的附來源，沒查到的說沒查到。 */
function licenceMark(place: string): Mark {
  const l = licenceOf(place)
  if (!l) return { text: '台灣駕照能不能用', known: 'none', tone: 'bad' }
  const src = l.thb ? from(data.thb) : l.url ? from({ title: l.title!, url: l.url }) : undefined
  return { text: l.text, known: src ? 'checked' : 'rule', ...(place === 'taiwan' ? {} : { tone: 'bad' as const }), ...(src ? { src } : {}) }
}
/** 這趟的人，判斷時要照顧的事。 */
function party(t: Trip) {
  const need = (x: string) => t.members.some((m) => m.needs.includes(x)), kid = t.members.some((m) => m.age === 'kid'), elder = t.members.some((m) => m.age === 'elder')
  return { n: t.members.length, kid, elder, slow: elder || need('走不久'), who: elder ? '長輩' : '有人', pram: need('要推車'), sick: need('會暈車'), sun: need('怕曬'), drive: drivers(t) }
}
type Draft = Record<string, Scored>
const start = (list: readonly (readonly [string, string])[], base: Record<string, number>): Draft => Object.fromEntries(list.map(([id, name]) => [id, { id, name, no: '', price: null, mins: null, known: 'none' as const, marks: [], score: base[id] ?? 0, plus: [], minus: [] }]))
const good = (x: Scored | undefined, n: number, why: string) => { if (x) { x.score += n; x.plus.push(why) } }
const bad = (x: Scored | undefined, n: number, why: string) => { if (x) { x.score -= n; x.minus.push(why) } }
const mark = (x: Scored | undefined, m: Mark) => x?.marks.push(m)

/** 跟在哪裡無關、跟這些人有關的加減分；當地和長途都用。理由先說地方再說人，所以加分的最後才放。 */
function people(t: Trip, d: Draft, place: string) {
  const p = party(t), later: (() => void)[] = [], plus = (x: Scored | undefined, n: number, why: string) => { later.push(() => good(x, n, why)) }, seat = (data.seat as Record<string, { text: string; title: string; url: string }>)[place === 'dolomites' ? 'italy' : place]
  if (p.n >= 5) { bad(d.taxi, 2, `${p.n} 個人要叫兩台`); plus(d.charter, 2, `${p.n} 個人坐得下一台`); plus(d.rent, 1, '一台大車坐得下'); mark(d.rent, { text: `${p.n} 個人要租大台的`, known: 'rule', tone: 'bad' }) }
  else if (p.n >= 3) plus(d.rent, 1, '一台車坐得下')
  if (p.sick) { bad(d.bus, 2, '有人會暈車'); bad(d.charter, 1, '有人會暈車'); bad(d.taxi, 1, '有人會暈車'); bad(d.rent, 1, '有人會暈車'); plus(d.train, 1, '比較不會暈車'); plus(d.metro, 1, '比較不會暈車') }
  if (p.kid && seat) { mark(d.rent, { text: seat.text, known: 'checked', tone: 'bad', src: from(seat) }); mark(d.taxi, { text: seat.text, known: 'checked', src: from(seat) }) }
  const l = licenceOf(place), m = licenceMark(place)
  mark(d.rent, m)
  if (d.rent) { if (l && !l.ok) d.rent.no = l.text; else if (!p.drive) d.rent.no = '還沒有人說要開車' }
  return { p, plus, finish: () => later.forEach((f) => f()) }
}
const cash = (n: number) => Math.round(n / 10) * 10
interface Fare { metro?: { cur: string; adult: number[]; kid: number[]; day?: boolean; text: string; title: string; url: string }; taxi?: { cur: string; first: number; km: number; each: number; m: number; text: string; title: string; url: string } }
/** 一天大概多少：單價是查到的，搭幾趟、多遠是假設，所以整個算估計。沒有單價的城市不估。 */
function prices(t: Trip, d: Draft, city: string | null) {
  const f = city ? (data.fare as Record<string, Fare>)[city] : undefined, kids = t.members.filter((m) => m.age === 'kid').length, big = t.members.length - kids, rate = (cur: string) => (cur === 'JPY' ? data.rate.JPY : 1)
  const put = (x: Scored, r: Range, cur: string, how: string, src: { text: string; title: string; url: string }) => {
    Object.assign(x, { price: [cash(r[0] * rate(cur)), cash(r[1] * rate(cur))], per: '一天', known: 'estimate' })
    x.marks.push({ text: src.text, known: 'checked', src: from(src) }, { text: how, known: 'estimate' })
  }
  if (f?.metro && d.metro) { const k = f.metro.day ? 1 : 4, at = (i: 0 | 1) => (f.metro!.adult[i]! * big + f.metro!.kid[i]! * kids) * k; put(d.metro, [at(0), at(1)], f.metro.cur, f.metro.day ? '全部的人各一張' : '全部的人一天搭 4 趟', f.metro) }
  if (f?.taxi && d.taxi) { const x = f.taxi, ride = (km: number) => x.first + Math.ceil(Math.max(0, km - x.km) * 1000 / x.m) * x.each, cars = Math.ceil(t.members.length / 4); put(d.taxi, [ride(3) * 4 * cars, ride(5) * 4 * cars], x.cur, `一天 4 趟、每趟 3 到 5 公里${cars > 1 ? `、${cars} 台` : ''}，不含塞車和夜間加成`, x) }
}
const BASE = {
  town: { walk: 4, bike: 2, metro: 0, bus: 5, train: 3, taxi: 4.5, charter: 1, rent: 3 },
  metro: { walk: 3, bike: 2, metro: 7, bus: 4, train: 4, taxi: 4, charter: 1, rent: 1 },
  car: { walk: 1, bike: 1, metro: 0, bus: 3, train: 2, taxi: 3, charter: 4, rent: 8 },
  foot: { walk: 8, bike: 2, metro: 0, bus: 4, train: 3, taxi: 3, charter: 1, rent: 0 },
  rail: { walk: 4, bike: 2, metro: 0, bus: 5, train: 8, taxi: 3, charter: 2, rent: 2 },
}
/** 一個地方裡面怎麼移動：八種全部看過，推薦一種。 */
export function rideBoard(t: Trip, s: Stop): Board {
  const city = cityOf(s), place = placeOf(s.place), has8 = (data.metro.cities as Record<string, string[]>)[s.place] ?? [], metro = has(has8, city)
  const kind = has(data.style.car, city) ? 'car' : has(data.style.foot, city) ? 'foot' : has(data.style.rail, city) ? 'rail'  : metro ? 'metro' : city || place.ease === 2 ? 'town' : place.ease === 1 ? 'car' : 'rail', d = start(RIDES, BASE[kind]), unknown: string[] = []
  const w = farOff(s) ? null : climateOf(s.place, monthOf(t)), { p, plus, finish } = people(t, d, s.place), list = from(data.metro)
  if (metro) { if (kind === 'car') d.metro!.score += 3; good(d.metro, 0, '班次多，不怕塞車'); mark(d.metro, { text: `${city}有地鐵`, known: 'checked', tone: 'good', src: list }); bad(d.rent, 0, '市區停車麻煩'); bad(d.bus, 0, '比地鐵容易塞車') }
  else if (city) { d.metro!.no = '這裡沒有地鐵'; mark(d.metro, { text: '不在有地鐵的城市名單裡', known: 'checked', src: list }) }
  else { bad(d.metro, 0, '不知道有沒有地鐵'); unknown.push(s.name === place.name ? '是哪個城市' : `${s.name}有沒有地鐵`) }
  if (has(data.norail, city)) d.train!.no = '這裡沒有火車可以跑景點'
  if (has(data.nocar, city)) { const why = '車子進不去'; d.rent!.no = why; d.charter!.no = why; d.taxi!.no = why }
  if (kind === 'car') { good(d.rent, 0, '景點分散，自己開最省時間'); good(d.charter, 1, '景點分散，不用自己開也到得了'); bad(d.charter, 0, '通常比自己開貴'); bad(d.bus, 1, '景點分散，要一直等車'); bad(d.walk, 0, '景點太分散'); bad(d.taxi, 0, '景點分散，來回叫車貴') }
  if (kind === 'foot') { good(d.walk, 0, '範圍小，走路就逛得完'); bad(d.bus, 0, '範圍小，等車反而慢') }
  if (kind === 'rail') { good(d.train, 0, '火車到得了主要景點'); bad(d.bus, 0, '火車到不了的地方再搭') }
  if (kind === 'town') { good(d.bus, 0, '不用找停車位'); good(d.taxi, 0, '門口上車，不用等班次') }
  bad(d.walk, 0, '只適合附近，遠的到不了'); bad(d.bike, 0, '不熟路又要顧行李'); bad(d.charter, 0, '通常要包整天，只逛市區用不到'); bad(d.rent, 0, '要找停車位'); bad(d.train, 0, '站比較少，還要再轉'); bad(d.taxi, 0, '一直搭比較貴'); bad(d.bus, 0, '要等車、會塞車')
  if (p.slow) { plus(d.taxi, 1.5, `${p.who}少走路`); plus(d.charter, 1, `${p.who}少走路`); bad(d.walk, kind === 'foot' ? 2 : 4, `${p.who}走不久`); bad(d.bike, 3, `${p.who}騎車不安全`); bad(d.bus, 0.5, `${p.who}站著等車累`); mark(d.metro, { text: `${p.who}累了，那一趟改叫車`, known: 'rule' }) }
  if (p.kid) { bad(d.bike, 2, '帶小孩騎車不安全'); bad(d.walk, kind === 'foot' ? 0.5 : 1, '小孩走不遠') }
  if (p.pram) { bad(d.bus, 1, '推車上下車不方便'); mark(d.metro, { text: '推車找有電梯的出口', known: 'rule' }) }
  if (p.sun) { bad(d.walk, 1, '有人怕曬'); bad(d.bike, 1, '有人怕曬') }
  if (w && (w.wet >= 15 || w.rain >= 200)) { const src = w.src; for (const x of [d.walk, d.bike]) { bad(x, 1, '那個月常下雨'); mark(x, { text: `那個月約 ${w.wet} 天下雨（${w.city}）`, known: 'checked', tone: 'bad', src }) } plus(d.metro, 0.5, '下雨也不怕') }
  if (w && w.high >= 32) { bad(d.walk, 1, '那個月太熱'); bad(d.bike, 2, '那個月太熱') }
  if (w && w.low <= 0) { bad(d.rent, 2, '冬天路面可能結冰'); bad(d.bike, 3, '冬天太冷') }
  if (p.slow && kind === 'foot') mark(d.walk, { text: `${p.who}累了就坐下來休息`, known: 'rule' })
  Object.assign(d.walk!, { price: [0, 0], known: 'rule' })
  finish(); prices(t, d, city)
  const b = recommend(`ride:${s.id}`, Object.values(d), { sim: true })
  if (b.pick === 'rent' && !licenceOf(s.place)) unknown.push('台灣駕照能不能用')
  if (['metro', 'bus', 'train'].includes(b.pick)) { const l = look('lasttrain', place, { t, range: null, cheapest: 0 }); if (l.state === 'unknown') unknown.push('末班車幾點'); else b.options[0]!.marks.push({ text: l.text, known: l.src ? 'checked' : 'rule', ...(l.state === 'no' ? {} : { tone: 'bad' as const }), ...(l.src ? { src: l.src } : {}) }) }
  if (!b.options[0]!.price) unknown.push('票價')
  return { ...b, unknown }
}
/** 有人能開車的話，哪幾站會改成租車；只有這時候才值得問人。 */
export function driveAsk(t: Trip): string[] {
  if (drivers(t)) return []
  const yes = { ...t, groups: [...t.groups, 'drive'] }
  return t.stops.filter((s) => rideBoard(yes, s).pick === 'rent').map((s) => s.name)
}

/** 一段路的兩頭；家不知道在哪，台灣先當從台北出發。 */
export interface Ends { a: Stop | null; b: Stop | null }
const FAST_NAME: Record<string, string> = { taiwan: '高鐵或台鐵', japan: '新幹線或特急', korea: 'KTX 高鐵', italy: '高鐵', dolomites: '火車' }
/** 站和站之間怎麼去：只看直線公里，不猜要坐多久。 */
export function legScores(t: Trip, { a, b }: Ends): { list: Scored[]; unknown: string[] } {
  const stop = b ?? a!, ca = a ? cityOf(a) : '台北', cb = b ? cityOf(b) : '台北', place = stop.place, d = start(LEG_RIDES, { walk: 0, bike: 0, metro: 0, bus: 4, train: 7, taxi: 2, charter: 3, rent: 3, fly: 0 }), unknown: string[] = []
  const whole = (!!a && !ca) || (!!b && !cb), km = whole ? null : Math.round(kmApart(a ? whereIs(a) : [25, 121.5], b ? whereIs(b) : [25, 121.5])), { p, plus, finish } = people(t, d, place), water = has(data.sea, ca) !== has(data.sea, cb) || (has(data.sea, ca) && ca !== cb), fast = data.fast.includes(place)
  if (d.train) d.train.name = (km ?? 99) > 60 && FAST_NAME[place] ? FAST_NAME[place]! : '火車'
  d.bus!.name = '客運或巴士'
  const far = km === null ? '跨城市' : `直線就有 ${km} 公里`
  if (km === null) unknown.push('是哪個城市')
  if (km === null || km > 3) d.walk!.no = far
  if (km === null || km > 15) d.bike!.no = far
  if (km === null || km > 20) d.metro!.no = '地鐵到不了別的城市'
  if (km !== null && km <= 20) { good(d.metro, 6, '很近，搭地鐵就到'); good(d.taxi, 4, '很近，行李不用搬') }
  if (water) { for (const x of ['walk', 'bike', 'metro', 'bus', 'train', 'taxi', 'charter', 'rent']) d[x]!.no = '隔著海'; good(d.fly, 5, '隔著海，只能飛或搭船') }
  const lost = [ca, cb].find((c) => has(data.norail, c))
  if (lost && !water) { d.train!.no = `火車到不了${lost}`; good(d.bus, 2, '不用自己開，也不用一直轉車'); good(d.charter, 1, '門口到門口，行李不用搬'); good(d.rent, 2, `${lost}自己開最方便`) }
  else { good(d.train, 0, fast ? '快，不怕塞車，行李放得下' : '不怕塞車，行李放得下'); if (placeOf(place).ease < 3) bad(d.train, 1, '班次可能不多'); if (place === 'usa' || place === 'canada') { bad(d.train, 4, '火車少又慢'); good(d.rent, 2, '路上想停就停') } bad(d.bus, 0, '會塞車，通常比火車久') }
  if (km !== null && km > (fast ? 600 : 400) && !water) { good(d.fly, 8, `${far}，飛比較省時間`); bad(d.train, 2, `${far}，坐太久`); bad(d.bus, 4, '坐太久'); bad(d.rent, 4, '開太久'); bad(d.charter, 4, '太遠') }
  else if (!water) bad(d.fly, 0, '距離不遠，進出機場不划算')
  if (km !== null && km > 250) { bad(d.bus, 1, '坐太久'); bad(d.rent, 1, '要開很久') }
  if (km !== null && km > 40) bad(d.taxi, 3, '距離遠，車資高')
  if (p.slow) { plus(d.charter, 1, `${p.who}不用轉車`); mark(d.train, { text: `${p.who}先訂有座位的`, known: 'rule' }); bad(d.bus, 0.5, `${p.who}坐久會累`) }
  if (p.drive && (has(data.style.car, ca) || has(data.style.car, cb))) good(d.rent, 2, '到了當地也要用車')
  for (const c of [ca, cb]) if (has(data.nocar, c)) { const x = `車子進不去${c}`; d.rent!.no ||= x; d.charter!.no ||= x }
  bad(d.charter, 0, '通常比大眾運輸貴'); bad(d.rent, 0, '甲地租乙地還常要加錢'); bad(d.taxi, 0, '通常比大眾運輸貴')
  for (const x of Object.values(d)) if (!x.no && km !== null) x.marks.unshift({ text: `直線約 ${km} 公里${a && b ? '' : '，先當從台北出發'}`, known: 'rule' })
  finish()
  return { list: Object.values(d), unknown }
}
