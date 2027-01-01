import { isWholeCountry, whereIs } from './cities'
import { estimate, legsOf } from './estimate'
import { placeOf } from './places'
import { kmApart } from './legs'
import { recommend, type Board, type Scored } from './best'
import { legScores, ON_SPOT, RIDE_NAME, type Ends, type Ride } from './ride'
import type { Call, CostKey, CostLine, Offer, Range, Stop, Trip } from './types'

/** 要訂的一段：一程車票機票，或一個地方住幾晚。從路線算出來，不用人自己列。 */
export interface Slot {
  id: string; kind: 'move' | 'stay'; name: string; from: string; to: string; nights: number
  /** 起點和終點的地名；住宿只有 b */
  a: string; b: string; round: boolean
  /** 跨國 */
  fly: boolean
}
const add = (d: string, n: number) => { if (!d) return ''; const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export function slotsOf(t: Pick<Trip, 'stops' | 'start' | 'days'>): Slot[] {
  const s = t.stops, first = s[0], last = s.at(-1)
  if (!first || !last) return []
  const out: Slot[] = [], home = (p: string) => (p === 'taiwan' ? '家' : '台灣'), end = add(t.start, t.days - 1)
  // 從哪裡進、從哪裡出都一樣，就是來回票
  const round = first === last || (first.place === last.place && kmApart(whereIs(first), whereIs(last)) < 60)
  const name = (x: { place: string; name: string }) => (x.place === 'taiwan' && isWholeCountry(x) ? '目的地' : x.name)
  out.push({ id: 'go', kind: 'move', name: `${home(first.place)} ${round ? '⇄' : '→'} ${name(first)}`, from: t.start, to: round ? end : t.start, nights: 0, a: home(first.place), b: name(first), round, fly: first.place !== 'taiwan' })
  let at = 0
  s.forEach((x, i) => {
    const day = add(t.start, at), p = s[i - 1]
    if (p) out.push({ id: `leg-${x.id}`, kind: 'move', name: `${name(p)} → ${name(x)}`, from: day, to: day, nights: 0, a: name(p), b: name(x), round: false, fly: p.place !== x.place && !(p.place === 'italy' && x.place === 'dolomites') && !(p.place === 'dolomites' && x.place === 'italy') })
    if (x.nights) out.push({ id: `stay-${x.id}`, kind: 'stay', name: `${name(x)}住 ${x.nights} 晚`, from: day, to: add(t.start, at + x.nights), nights: x.nights, a: '', b: x.place === 'taiwan' || isWholeCountry(x) ? name(x) : `${x.name}, ${placeOf(x.place).name}`, round: false, fly: false })
    at += x.nights
  })
  if (!round) out.push({ id: 'home', kind: 'move', name: `${name(last)} → ${home(last.place)}`, from: end, to: end, nights: 0, a: name(last), b: home(last.place), round: false, fly: last.place !== 'taiwan' })
  return out
}
/** 這一段的兩頭是哪兩站；家那一頭是 null。 */
export function endsOf(t: Pick<Trip, 'stops'>, s: Slot): Ends {
  const at = s.id === 'go' ? 0 : s.id === 'home' ? t.stops.length : t.stops.findIndex((x) => s.id === `leg-${x.id}`), stop = (i: number): Stop | null => t.stops[i] ?? null
  return { a: stop(at - 1), b: stop(at) }
}
/** 不用搭飛機、可以用車子或火車走的那幾段。 */
export const isGround = (s: Slot) => s.kind === 'move' && !s.fly
/** 訂好了，或是到現場再搭就好。 */
export const handled = (o: Offer | undefined) => !!o && (o.state === 'booked' || (o.state === 'picked' && ON_SPOT.includes(o.ride ?? '')))
export type Choice = Pick<Offer, 'title' | 'price' | 'mins' | 'refund' | 'until' | 'note' | 'url' | 'ride' | 'best' | 'why' | 'no' | 'sim'> & { id: string; old: boolean; checkedAt: string }
/** 這一段手上有哪些可以比：AI 交的草稿排前面，再來是已經記下來、沒選的。 */
export function choicesOf(t: Trip, s: Slot): Choice[] {
  const d = t.drafts.find((x) => x.field === `offer:${s.id}`), got = chosenOf(t, s.id)
  const drafts = (d?.options ?? []).flatMap((o, n): Choice[] => { const i = o.calls.find((c) => c.name === 'offer.add')?.input as Partial<Offer> | undefined; return i ? [{ id: `${d!.id}-${n}`, title: i.title ?? o.label, price: i.price ?? null, mins: i.mins ?? null, refund: i.refund ?? '', until: i.until ?? '', note: i.note ?? '', url: i.url || (o.sources[0]?.url ?? ''), ride: i.ride, best: i.best, why: i.why, no: i.no, checkedAt: o.sources[0]?.checkedAt ?? d!.at.slice(0, 10), ...(d!.sim ? { sim: true as const } : {}), old: false }] : [] })
  return [...drafts, ...t.offers.filter((o) => o.slot === s.id && o !== got).map((o) => ({ ...o, old: !fresh(o, s) }))]
}
/** 還沒選，或日期改過要重選的。 */
export const openSlots = (t: Trip) => slotsOf(t).filter((s) => { const o = chosenOf(t, s.id); return !o || !fresh(o, s) })
/** 照推薦選這一段，要做的那一件事。 */
export function takeCall(t: Trip, s: Slot, id: string, b: Board): Call {
  const d = t.drafts.find((x) => x.field === `offer:${s.id}`), n = d?.options.findIndex((_, k) => id === `${d.id}-${k}`) ?? -1
  return n >= 0 ? { name: 'draft.accept', input: { picks: [{ id: d!.id, options: [n] }] } } : t.offers.some((o) => o.id === id) ? { name: 'offer.pick', input: { id } } : { name: 'offer.add', input: wayOffer(s, id, b) }
}
/** 還沒選、但已經有推薦的每一段：可以一次照推薦。已經訂好的不動，留給人處理。 */
export const suggested = (t: Trip): { slot: Slot; name: string; sim: boolean; call: Call }[] => openSlots(t).flatMap((s) => {
  if (chosenOf(t, s.id)?.state === 'booked') return []
  const rows = choicesOf(t, s), b = offerBoard(t, s, rows), top = b.options.find((o) => o.id === b.pick)
  return top && !top.no ? [{ slot: s, name: top.name, sim: !!rows.find((r) => r.id === top.id)?.sim, call: takeCall(t, s, top.id, b) }] : []
})
/** 這一段全部看過，只推薦一個。AI 說了推薦哪一個就聽它的，不然照價格、時間、能不能退和同行的人來挑。 */
export function offerBoard(t: Trip, s: Slot, rows: Choice[]): Board {
  const live = rows.filter((r) => !r.old && !r.no), prices = live.flatMap((r) => (r.price === null ? [] : [r.price])), times = live.flatMap((r) => (r.mins ? [r.mins] : [])), [low, high, fast] = [Math.min(...prices), Math.max(...prices), Math.min(...times)]
  const ground = isGround(s) ? legScores(t, endsOf(t, s)) : null, slow = t.members.some((m) => m.age !== 'adult')
  const list = rows.map((r): Scored => {
    const way = ground?.list.find((x) => x.id === r.ride), plus: string[] = [], minus: string[] = [], src = r.url && !r.sim ? { title: r.title, url: r.url, checkedAt: r.checkedAt } : undefined
    let score = way?.score ?? 0
    const add = (n: number, why: string) => { score += n; (n > 0 ? plus : minus).push(why) }
    if (r.price !== null && high > low) { score += 2 * (high - r.price) / (high - low); if (r.price === low) plus.push('最便宜') }
    if (r.mins && times.length > 1 && r.mins === fast && times.some((x) => x > fast)) add(slow ? 2.5 : 1.5, slow ? '最快，老小比較不累' : '最快')
    if (r.refund === 'free') add(1.5, `${r.until ? `${+r.until.slice(5, 7)}/${+r.until.slice(8, 10)} 前` : ''}可以免費取消`)
    if (r.mins && times.length > 1 && r.mins > fast) minus.push('路上比較久')
    if (r.price !== null && r.price > low) minus.push('比較貴')
    if (r.refund === 'no') add(-1, '不能退')
    if (r.price === null) add(-1, '價格還沒查到')
    if (r.best) { score += 100; plus.unshift(...(r.why ? [r.why] : r.note ? [r.note] : [])) } else if (r.why) { minus.unshift(r.why) }
    plus.push(...(way?.plus ?? [])); minus.push(...(way?.minus ?? []))
    return {
      id: r.id, name: r.title, no: r.old ? '日期改過，要重查' : r.no || way?.no || '', price: r.price === null ? null : [r.price, r.price], mins: r.mins ? [r.mins, r.mins] : null, known: r.sim ? 'estimate' : src ? 'checked' : 'rule', score, plus, minus,
      marks: [...(r.note ? [{ text: r.note, known: 'rule' as const }] : []), ...(r.refund === '' ? [{ text: '能不能退', known: 'none' as const }] : []), ...(src ? [{ text: '可以訂的那一頁', known: 'checked' as const, src }] : []), ...(way?.marks ?? [])],
    }
  })
  // 還沒有人查的走法也留著，才看得出全部看過
  const rest = (ground?.list ?? []).filter((x) => !rows.some((r) => r.ride === x.id && !r.old)).map((x) => ({ ...x, minus: rows.length ? [...x.minus] : x.minus }))
  const b = recommend(`offer:${s.id}`, [...list, ...rest], rows.every((r) => r.sim) ? { sim: true } : {}), top = b.options.find((o) => o.id === b.pick)
  return { ...b, unknown: [...(ground?.unknown ?? []), ...(top && !top.price && !ON_SPOT.includes(b.pick) ? ['票價和班次'] : [])] }
}
/** 選了還沒有人查過的走法：先記下怎麼去，價格之後再查。 */
export const wayOffer = (s: Slot, id: string, b: Board) => ({ slot: s.id, title: b.options.find((o) => o.id === id)?.name ?? RIDE_NAME[id as Ride], ride: id, note: id === b.pick ? b.options[0]!.why : '', pick: true })

/** 改過日期以後，以前查的就不能算數。 */
export const fresh = (o: Offer, s: Slot) => o.from === s.from && o.to === s.to
export const chosenOf = (t: Pick<Trip, 'offers'>, slot: string) => t.offers.find((o) => o.slot === slot && o.state !== 'idea')
/** 已經訂了，但路線改掉了，要人自己去處理的。 */
export const orphans = (t: Trip) => { const s = slotsOf(t); return t.offers.filter((o) => { const x = s.find((y) => y.id === o.slot); return o.state === 'booked' && (!x || !fresh(o, x)) }) }

export interface Out { name: string; url: string; note?: string }
const q = encodeURIComponent
/** 帶著日期和人數到訂票網站；不帶姓名，也不在這裡付款。 */
export function linksOf(t: Trip, slot: Slot, ride?: string): Out[] {
  const real = (x: string) => (x === '目的地' ? '台灣' : x), s = { ...slot, a: real(slot.a), b: real(slot.b) }
  const grown = t.members.filter((m) => m.age !== 'kid').length || 1, kids = t.members.length - t.members.filter((m) => m.age !== 'kid').length
  if (s.kind === 'stay') return [
    { name: 'Booking.com', url: `https://www.booking.com/searchresults.html?ss=${q(s.b)}${s.from ? `&checkin=${s.from}&checkout=${s.to}` : ''}&group_adults=${grown}&group_children=0&no_rooms=1`, ...(kids ? { note: `${kids} 個小孩到網站再加，要填年齡` } : {}) },
    { name: 'Google 地圖看位置', url: `https://www.google.com/maps/search/?api=1&query=${q(`${s.b} 住宿`)}` },
  ]
  const near = s.a === '家' || !s.a ? s.b : s.a, find = (what: string): Out => ({ name: `Google 地圖找${what}`, url: `https://www.google.com/maps/search/?api=1&query=${q(`${near} ${what}`)}` })
  if (ride === 'rent') return [find('租車')]
  if (ride === 'charter') return [find('包車')]
  const en = (x: string) => (x === '台灣' ? 'Taipei' : x)
  if (s.fly || ride === 'fly') return [{ name: 'Google 航班', url: `https://www.google.com/travel/flights?q=${q(s.round ? `Round trip flights from ${en(s.a)} to ${en(s.b)}${s.from ? ` on ${s.from} returning ${s.to}` : ''}` : `One-way flights from ${en(s.a)} to ${en(s.b)}${s.from ? ` on ${s.from}` : ''}`)}`, note: `${grown + kids} 個人到網站再選${s.a === '台灣' || s.b === '台灣' ? '，先用台北出發' : ''}` }]
  const maps = { name: 'Google 地圖看怎麼去', url: `https://www.google.com/maps/dir/?api=1${s.a === '家' ? '' : `&origin=${q(s.a)}`}&destination=${q(s.b === '家' ? '台北車站' : s.b)}&travelmode=transit` }
  const taiwan = t.stops.every((x) => x.place === 'taiwan')
  return taiwan && ride !== 'bus' ? [{ name: '台鐵', url: 'https://www.railway.gov.tw/' }, { name: '高鐵', url: 'https://www.thsrc.com.tw/' }, maps] : [maps]
}

/** 訂位代號、護照號碼這類不留在行程裡。航班號碼（像 BR198）不算。 */
export const noCodes = (s: string) => s
  .replace(/((?:訂單|訂位|確認|預訂|護照|booking|confirmation|reservation|passport|PNR|PIN)[^\n]{0,14}?)(?<![A-Za-z0-9])(?=[A-Za-z-]*\d|[A-Z]{6}\b)[A-Za-z0-9-]{4,}/gi, '$1（不存）')
  .replace(/(?<![A-Za-z0-9-])(?![A-Z0-9]{2}\d{1,4}(?![A-Za-z0-9]))(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{6,20}(?![A-Za-z0-9-])/g, '（不存）').replace(/(?<![\d-])\d{8,}(?![\d-])/g, '（不存）')

export interface Receipt { price: number | null; /** 不是台幣，要人自己換算 */ other: string; refund: Offer['refund']; until: string; /** 信裡的日期和這一段對不對得上；沒寫日期就是 null */ dates: boolean | null }
const num = (s: string) => +s.replace(/,/g, '')
const AMOUNT = String.raw`\d[\d,]*`
/** 從貼上的確認信讀出金額、日期、能不能退。讀不到就空著，原文不留。 */
export function readReceipt(text: string, s: Pick<Slot, 'from' | 'to'>): Receipt {
  const lines = text.slice(0, 20_000).normalize('NFKC').split(/\n+/), year = +(s.from || '0').slice(0, 4)
  const twd = (l: string) => [...l.matchAll(new RegExp(String.raw`(?:NT\$|NTD|TWD|新[台臺]幣)\s*(${AMOUNT})|(${AMOUNT})\s*(?:TWD|NTD|元)`, 'gi'))].map((m) => num(m[1] ?? m[2]!))
  const total = lines.filter((l) => /總|合計|total|grand/i.test(l)).flatMap(twd), all = lines.flatMap(twd), price = total.length ? Math.max(...total) : all.length ? Math.max(...all) : null
  const other = price === null ? (text.match(new RegExp(String.raw`(?:JPY|¥|USD|US\$|EUR|€|KRW|₩|CHF|THB)\s*${AMOUNT}(?:\.\d\d)?|${AMOUNT}\s*(?:日[圓元幣]|円|美[元金]|歐元|韓[元圜])`, 'i'))?.[0] ?? '') : ''
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const iso = (y: number, m: number, d: number) => (y && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '')
  const days = (l: string): string[] => {
    const full = [...l.matchAll(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/g)].map((m) => iso(+m[1]!, +m[2]!, +m[3]!))
    const en = [...l.matchAll(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})|([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/g)].map((m) => iso(+(m[3] ?? m[6])!, MON.indexOf((m[2] ?? m[4])!.toLowerCase()) + 1, +(m[1] ?? m[5])!))
    const short = full.length ? [] : [...l.matchAll(/(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)].map((m) => iso(year, +m[1]!, +m[2]!))
    return [...full, ...en, ...short].filter(Boolean)
  }
  const no = lines.some((l) => /不可退|不能退|不得退|無法(免費)?取消|不可取消|non-?refundable/i.test(l))
  const free = lines.findIndex((l) => /免費取消|free cancell?ation|取消期限|cancel (?:for free|free)/i.test(l) && !/無法免費取消|no free/i.test(l))
  const until = free < 0 ? '' : days(lines[free]!)[0] ?? days(lines[free + 1] ?? '')[0] ?? ''
  const seen = lines.filter((_, i) => i !== free).flatMap(days)
  return { price, other, refund: free >= 0 ? 'free' : no ? 'no' : '', until, dates: seen.length && s.from ? seen.includes(s.from) : null }
}

export const OFFER_BASIS = '各段查到的價格加起來'
/** 各段選好的價格蓋過估計；還沒查的那幾段繼續用估的。示範的不算查到。 */
export function offerCost(t: Trip, key: CostKey, est: Range | undefined): Omit<CostLine, 'checkedAt'> | null {
  if (key !== 'move' && key !== 'stay') return null
  const slots = slotsOf(t).filter((s) => s.kind === key), got = slots.flatMap((s) => { const o = chosenOf(t, s.id); return o && !o.sim && o.price !== null && fresh(o, s) ? [{ s, o }] : [] })
  if (!got.length) return null
  const paid = got.reduce((n, x) => n + x.o.price!, 0), left = slots.length - got.length
  if (!left) return { range: [paid, paid], status: got.every((x) => x.o.state === 'booked') ? 'booked' : 'checked', basis: OFFER_BASIS, source: '' }
  // 機票的估計只有來回那一段；住宿照晚數分
  const big = key === 'move' && slots[0]!.fly, rest = big ? (got.some((x) => x.s.id === 'go') ? 0 : 1) : key === 'stay' ? 1 - got.reduce((n, x) => n + x.s.nights, 0) / slots.reduce((n, s) => n + s.nights, 0) : left / slots.length
  const r = (n: number) => Math.round(n / 100) * 100
  return { range: [paid + r((est?.[0] ?? 0) * rest), paid + r((est?.[1] ?? 0) * rest)], status: 'estimate', basis: `${got.length} 段查到了，${left} 段還沒`, source: '' }
}

export interface OfferIn { slot: string; title: string; best?: true; why?: string; price: number | null; mins?: number | null; refund?: Offer['refund']; until?: string; note?: string }
/** 示範選項：價格從估計拆出來，只讓人試流程，不會算進花費。沒有估計的就不寫價格。 */
export function demoOffers(t: Trip, s: Slot): OfferIn[] {
  const e = estimate(legsOf(t), t.members, t.kidShare), nights = t.stops.reduce((n, x) => n + x.nights, 0), r = (n: number) => Math.round(n / 100) * 100
  // 不跨國的那幾段，照距離和同行的人推薦，不用示範的班次
  if (isGround(s)) return []
  const before = (n: number) => add(s.from, -n)
  if (s.kind === 'stay') {
    const p = (k: number) => (e?.stay && nights ? r(((e.stay[0] + (e.stay[1] - e.stay[0]) * k) * s.nights) / nights) : null)
    const slow = t.members.some((m) => m.age !== 'adult')
    return [{ slot: s.id, title: '車站旁的旅館', ...(slow ? { best: true as const, why: '離車站近，老小不用走遠' } : {}), price: p(0.7), refund: 'free', until: before(7), note: '走路 3 分鐘到車站，行李好拿' }, { slot: s.id, title: '老街裡的民宿', price: p(0.4), refund: 'free', until: before(14), note: '有廚房和洗衣機，走 12 分鐘到車站' }, { slot: s.id, title: '遠一站的公寓', price: p(0.05), refund: 'no', note: '最省，每天多坐 20 分鐘車' }]
  }
  if (s.id === 'go' || s.id === 'home') {
    const p = (k: number) => (e?.move ? r((e.move[0] + (e.move[1] - e.move[0]) * k) * (s.round ? 1 : 0.5)) : null), h = placeOf(t.stops[s.id === 'go' ? 0 : t.stops.length - 1]!.place).hours
    return [{ slot: s.id, title: '直飛，白天到', price: p(0.55), mins: h ? h[0] * 60 : null, refund: 'free', until: before(30), note: '含行李，到了還能吃晚餐' }, { slot: s.id, title: '直飛，清晨出發', price: p(0.25), mins: h ? h[0] * 60 : null, refund: 'no', note: '便宜，但半夜就要出門' }, { slot: s.id, title: '轉機一次', price: p(0), mins: h ? h[1] * 60 + 180 : null, refund: 'no', note: '最省，帶小孩長輩比較累' }]
  }
  return [{ slot: s.id, title: '直飛', price: null, note: '跨國這一段沒有價格資料' }, { slot: s.id, title: '轉機或火車', price: null, note: '跨國這一段沒有價格資料' }]
}
