import data from '../data/savings.json'
import { recommend, type Board, type Mark, type Scored } from './best'
import { chosenOf, fresh, slotsOf } from './book'
import { breaksMet } from './cares'
import { perHead } from './estimate'
import { festivalOf } from './festivals'
import { review } from './review'
import { drivers } from './ride'
import { addDays } from './road'
import { bestOf } from './topics'
import { borrowed } from './wide'
import type { Call, Range, Saved, SavingWay, Source, Trip } from './types'

/**
 * 省錢建議：五種省法每次都看過，只先推薦一個。
 * 只改日期、住宿選項和提醒，不拿掉任何景點、願望或要確認的事。金額都是估計，沒有依據就不寫。
 */
export const WAYS: Record<SavingWay, string> = { date: '換日期', stay: '換住宿', pass: '交通票券', meal: '餐食', ticket: '優惠票' }
export interface Saving extends Scored { way: SavingWay; calls: Call[]; /** 採用後看這個還在不在，不在就不算省到 */ ref: string; /** 示範價格，不算進省下的錢 */ sim?: true; /** 可能會改變推薦、還沒查到的 */ lack?: string }
export const wayOf = (id: string) => id.split(':')[0] as SavingWay

const src = (x: { title: string; url: string }): Source => ({ title: x.title, url: x.url, checkedAt: data.checkedAt })
const hundred = (n: number) => Math.round(n / 100) * 100
/** 有上下限的金額；太小就當作省不到。 */
const money = (a: number, b: number): Range | null => { const r: Range = [Math.max(0, hundred(Math.min(a, b))), hundred(Math.max(a, b))]; return r[1] > 0 ? r : null }
const week = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay()
const inCity = <T>(o: Record<string, T>, name: string): [string, T] | null => Object.entries(o).find(([k]) => name.includes(k)) ?? null
/** 省得多的在前；比較累的打折；示範的排在有依據的後面，沒有金額的再後面。 */
const score = (save: Range | null, ease: number, sim = false) => (save ? ((save[0] + save[1]) / 2) * ease * (sim ? 1e-6 : 1) : -1)
const make = (way: SavingWay, id: string, name: string, o: Partial<Saving>, ease = 1): Saving => ({ way, id, name, no: '', price: null, save: null, mins: null, known: o.save ? 'estimate' : 'none', marks: [], plus: [], calls: [], ref: '', ...o, minus: o.minus ?? [o.sim ? '價格是示範的，查到真的再比' : o.save ? '省得比較少' : '還沒查到能省多少'], score: score(o.save ?? null, ease, o.sim) - (o.sim && !o.save ? 1 : 0) })
const cannot = (way: SavingWay, no: string) => make(way, way, WAYS[way], { no })
const slow = (t: Trip) => t.members.some((m) => m.age !== 'adult' || m.needs.includes('走不久'))
const taiwan = (t: Trip) => t.stops.every((s) => s.place === 'taiwan')
/** 有人走不久，每天多坐車、多走路的就不推薦。 */
const tired = (t: Trip) => t.members.some((m) => m.needs.includes('走不久')), FAR = /多坐|遠一站|走 (?:1\d|[2-9]\d) 分/, TOO_FAR = '每天要多走多坐車，有人走不久'
/** 出發前要記得買的，用期限提醒；同名的換掉，不會重複。 */
const remind = (t: Trip, title: string, date: string, ifMissed: string): Call[] => [...t.deadlines.filter((d) => d.title === title).map((d) => ({ name: 'deadline.remove', input: { id: d.id } })), { name: 'deadline.add', input: { title, date, ifMissed } }]

/** 週六的房價是平日的幾倍；沒查過的城市是 null。 */
function satOf(s: Trip['stops'][number]): { x: Range; src: Source } | null {
  const { japan, taiwan } = data.saturday
  if (s.place === 'taiwan') return { x: [1 / (1 - taiwan.off[0]!), 1 / (1 - taiwan.off[1]!)], src: src(taiwan) }
  const hit = s.place === 'japan' && inCity(japan.city, s.name)
  return hit ? { x: [hit[1], hit[1]], src: src(japan) } : null
}
/** 從 start 出發，每一站碰到幾個週六晚上。 */
function saturdays(t: Trip, start: string): number[] { let at = 0; return t.stops.map((s) => { const n = Array.from({ length: s.nights }, (_, i) => week(addDays(start, at + i))).filter((d) => d === 6).length; at += s.nights; return n }) }
const workdays = (t: Trip, start: string) => Array.from({ length: t.days }, (_, i) => week(addDays(start, i))).filter((d) => d > 0 && d < 6).length

function date(t: Trip, today: string): Saving {
  if (!t.start) return cannot('date', '還沒選出發日')
  if (t.offers.some((o) => o.state === 'booked') || ['move', 'stay'].some((k) => ['booked', 'actual'].includes(t.costs[k as 'move' | 'stay']?.status ?? '')) || t.plan.some((d) => d.items.some((i) => i.fixed))) return cannot('date', '已經有訂好的，換日期反而要付取消費')
  const breaks = (start: string) => new Set(t.stops.flatMap((s) => breaksMet(s.place, { ...t, start }).map((b) => b.name)))
  const closed = (start: string) => review({ ...t, start }).filter((f) => f.kind === 'closed').map((f) => f.id)
  // 節慶多半在晚上，回家那天才碰到的不算
  const nights = t.stops.reduce((n, s) => n + s.nights, 0), stay = t.costs.stay?.range, stays = { ...t, days: Math.max(1, nights) }, fest = (festivalOf(stays) ?? festivalOf(t))?.id, was = saturdays(t, t.start), met = breaks(t.start), shut = new Set(closed(t.start)), work = workdays(t, t.start)
  const gain = (start: string): Range => {
    const now = saturdays(t, start), out: Range = [0, 0]
    // 估計的每晚是一週平均，先換回平日價，再算少住幾個週六
    if (stay && nights) t.stops.forEach((s, i) => { const x = satOf(s)?.x; if (x) for (const k of [0, 1] as const) out[k] += (was[i]! - now[i]!) * (x[k] - 1) * ((stay[k] / nights) * 7) / (6 + x[k]) })
    return out
  }
  const list = [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].flatMap((n) => {
    const start = addDays(t.start, n), hit = breaks(start), save = gain(start), flee = [...met].filter((x) => !hit.has(x))
    if (start <= today || (fest && festivalOf({ ...stays, start })?.id !== fest) || [...hit].some((x) => !met.has(x)) || closed(start).some((x) => !shut.has(x)) || save[1] < 0 || (!money(...save) && !flee.length)) return []
    return [{ n, start, save, flee, leave: Math.max(0, workdays(t, start) - work) }]
  }).sort((a, b) => b.flee.length - a.flee.length || b.save[1] - a.save[1] || a.leave - b.leave || Math.abs(a.n) - Math.abs(b.n))
  const top = list[0]
  if (!top) return cannot('date', t.stops.some(satOf) || met.size ? '前後六天沒有更便宜又不影響行程的' : '這些地方平日和週六差多少還沒查到')
  const fewer = was.reduce((a, b) => a + b, 0) - saturdays(t, top.start).reduce((a, b) => a + b, 0), cities = t.stops.flatMap((s) => { const x = satOf(s); return x ? [{ s, x }] : [] }), md = `${+top.start.slice(5, 7)}/${+top.start.slice(8)}`
  const marks: Mark[] = [...new Map(cities.map(({ s, x }) => [x.src.url + s.name, { text: `${s.place === 'taiwan' ? '台灣' : s.name}週六約比平日貴 ${[...new Set(x.x.map((n) => Math.round((n - 1) * 100)))].join('–')}%`, known: 'checked', src: x.src } as Mark])).values()].slice(0, 4)
  if (top.leave) marks.push({ text: `要多請 ${top.leave} 天假，先問大家可不可以`, known: 'rule', tone: 'bad' })
  return make('date', `date:${top.start}`, `改成 ${md}（${'日一二三四五六'[week(top.start)]}）出發`, {
    save: fewer > 0 ? money(...top.save) : null, marks, calls: [{ name: 'trip.setStart', input: { start: top.start } }], ref: top.start, lack: '機票車票會差多少',
    plus: [...top.flee.map((x) => `避開${x}`), ...(fewer > 0 ? [`少住 ${fewer} 個週六晚上`] : []), ...(top.leave ? [`要多請 ${top.leave} 天假`] : ['不用多請假'])], ...(top.leave && { minus: [`要多請 ${top.leave} 天假`] }),
  }, 1 / (1 + top.leave * 0.25))
}

function stay(t: Trip): Saving {
  const slots = slotsOf(t).filter((s) => s.kind === 'stay'), ease = slow(t) ? 0.7 : 0.85
  if (!slots.length) return cannot('stay', '這趟不用住宿')
  const swaps = slots.flatMap((s) => {
    const got = chosenOf(t, s.id)
    if (!got || got.state === 'booked' || got.price === null || !fresh(got, s)) return []
    return t.offers.filter((o) => o.slot === s.id && o !== got && o.price !== null && o.price < got.price! && fresh(o, s)).map((o): Saving => {
      const less = got.price! - o.price!, sim = !!(o.sim || got.sim), stiff = o.refund !== 'free' && got.refund === 'free'
      const from: Source | undefined = o.url && !sim ? { title: o.title, url: o.url, checkedAt: o.checkedAt } : undefined
      return make('stay', `stay:${o.id}`, `${s.b.split(',')[0]}改住${o.title}`, {
        save: sim ? null : [less, less], ...(tired(t) && FAR.test(`${o.title}${o.note}`) ? { no: TOO_FAR } : {}), ...(from ? { known: 'checked' as const } : {}), ...(sim ? { sim: true as const } : {}), calls: [{ name: 'offer.pick', input: { id: o.id } }], ref: o.id, plus: [`${sim ? '示範的價格' : ''}比${got.title}便宜`, ...(o.note ? [o.note] : [])], ...(stiff && !sim ? { minus: ['省錢，但不能免費取消'] } : {}),
        marks: [...(from ? [{ text: '這個價格的來源', known: 'checked' as const, src: from }] : sim ? [{ text: '示範的價格，不是真的查到的', known: 'estimate' as const }] : []), ...(stiff ? [{ text: '不一定能免費取消，先看清楚', known: 'rule' as const, tone: 'bad' as const }] : []), { text: '離車站遠不遠，先看地圖', known: 'none' as const }],
      }, ease * (stiff ? 0.6 : 1))
    })
  }).sort((a, b) => +!!a.no - +!!b.no || b.score - a.score)
  if (swaps[0]) return swaps[0]
  const w = data.ward, free = slots.find((s) => s.b.includes(w.city) && !chosenOf(t, s.id)), nights = slots.reduce((n, s) => n + s.nights, 0), est = t.costs.stay
  if (free) {
    if (tired(t)) return cannot('stay', TOO_FAR)
    const title = `${w.to.map(([n]) => n).join('或')}的旅館`, off = w.to.map(([, p]) => 1 - +p! / +w.from[1]!), each = est?.status === 'estimate' ? est.range.map((n) => (n * free.nights) / nights) : null
    return make('stay', `stay:${free.id}`, `住${title}`, {
      save: each && money(each[0]! * Math.min(...off), each[1]! * Math.max(...off)), ref: title, calls: [{ name: 'offer.add', input: { slot: free.id, title, note: `平均比${w.from[0]}便宜，每天多坐一段車`, url: w.url } }], plus: [`平均比${w.from[0]}便宜 ${off.map((n) => Math.round(n * 100)).sort((a, b) => a - b).join('–')}%`],
      marks: [{ text: `一間房平均 ${w.to.map(([n, p]) => `${n} ${(+p!).toLocaleString('en-US')}`).join('、')}，${w.from[0]} ${(+w.from[1]!).toLocaleString('en-US')} 日圓`, known: 'checked', src: src(w) }, { text: `假設本來會住${w.from[0]}那一帶`, known: 'estimate' }, { text: '每天多坐一段車', known: 'rule', tone: 'bad' }], ...(slow(t) ? { minus: ['省得多，但每天多坐車，長輩小孩比較累'] } : {}),
    }, ease)
  }
  return cannot('stay', slots.every((s) => chosenOf(t, s.id)?.state === 'booked') ? '住宿都訂好了' : slots.some((s) => chosenOf(t, s.id)) ? '手上沒有更便宜的選項' : '還沒有住宿選項可以比')
}

/** 一天搭幾趟是假設，畫面會寫出來。 */
const RIDE_A_DAY: Range = [4, 6]
function pass(t: Trip, today: string): Saving {
  if (taiwan(t)) return early(t, today)
  const c = { adult: t.members.filter((m) => m.age !== 'kid').length, kid: t.members.filter((m) => m.age === 'kid').length }, list: Saving[] = []
  let at = 0
  for (const s of t.stops) {
    const from = at, hit = s.place === 'japan' ? inCity(data.pass, s.name) : null; at += s.nights
    if (!hit || !s.nights) continue
    const p = hit[1], days = s.nights, ride = bestOf(t, `ride:${s.id}`)?.pick
    const one = 'days' in p ? Math.floor(days / 3) * p.days[2]! + (days % 3 ? p.days[(days % 3) - 1]! : 0) : Array.from({ length: days }, (_, i) => (t.start && [0, 6].includes(week(addDays(t.start, from + i))) ? p.end : p.week)).reduce((a, b) => a + b, 0), small = 'kidDay' in p ? p.kidDay * days : one * p.kid
    const less = (k: 0 | 1) => { const trips = RIDE_A_DAY[k] * days * p.fare[k]!; return ((trips - one) * c.adult + (trips * p.kid - small) * c.kid) * data.jpy.rate }
    const save = money(less(0), less(1)), even = Math.ceil(one / days / p.fare[0]!)
    if (!save || (ride && ride !== 'metro')) { list.push({ ...cannot('pass', save ? `${s.name}主要不是搭地鐵` : `${s.name}只住 ${days} 晚，買票券不划算`), name: p.name }); continue }
    list.push(make('pass', `pass:${s.id}`, `買${p.name}`, {
      save, ref: `${s.name}買${p.name}`.slice(0, 60), calls: t.start ? remind(t, `${s.name}買${p.name}`.slice(0, 60), addDays(t.start, from), '一趟一趟買比較貴') : [], ...(t.start ? {} : { no: '先選出發日，才知道哪天買' }), plus: [`${s.name}一天搭 ${even} 趟以上就划算`],
      marks: [{ text: `票券每個大人一共 ${one.toLocaleString('en-US')} 日圓`, known: 'checked', src: src(p) }, { text: `單程 ${p.fare.join('–')} 日圓`, known: 'checked', src: { title: p.fareTitle, url: p.fareUrl, checkedAt: data.checkedAt } }, { text: `假設住幾晚就玩幾天，一天搭 ${RIDE_A_DAY.join('–')} 趟`, known: 'estimate' }, { text: `1 日圓換 ${data.jpy.rate} 台幣`, known: 'checked', src: src(data.jpy) }, { text: `搭不到 ${even} 趟的日子就別買`, known: 'rule', tone: 'bad' }],
    }))
  }
  const got = new Set(savedNow(t).map((x) => x.ref))
  return list.filter((x) => !got.has(x.ref)).sort((a, b) => +!!a.no - +!!b.no || b.score - a.score)[0] ?? cannot('pass', list.length ? '買過的都記下來了' : '這些城市的票券還沒查到')
}
function early(t: Trip, today: string): Saving {
  const go = slotsOf(t).find((s) => s.id === 'go'), o = go && chosenOf(t, go.id), e = data.early, adults = t.members.filter((m) => m.age === 'adult').length, last = t.start && addDays(t.start, -e.before), title = '買高鐵早鳥票'
  const no = drivers(t) ? '你們自己開車' : o?.state === 'booked' ? '車票訂好了' : o && !o.title.includes('高鐵') ? '選的不是高鐵' : !t.start ? '還沒選出發日' : last <= today ? `來不及，要在出發 ${e.before} 天前買` : !adults ? '長輩和小孩直接買半價票更省' : ''
  if (no) return { ...cannot('pass', no), name: '高鐵早鳥票' }
  // 有真的票價才算得出省多少
  const each = o && !o.sim && o.price !== null && fresh(o, go!) ? o.price / (adults + (t.members.length - adults) / 2) : null
  return make('pass', 'pass:early', title, {
    save: each === null ? null : money(each * adults * e.off[0]!, each * adults * e.off[1]!), ref: title, calls: remind(t, title, last, '只剩原價'), plus: ['大人票最低 65 折', '越早買折扣越多'],
    marks: [{ text: `大人票 65 折、8 折、9 折，賣完就沒有，最晚出發前 ${e.before} 天買`, known: 'checked', src: src(e) }, { text: '不是每班車都有，要先查班次', known: 'none' }], ...(each ? {} : { minus: ['有搭高鐵才用得到，票價還沒查'] }),
  })
}
const LUNCH = '想吃好的排這一餐，晚上吃簡單'
const between = (x: string, a: string, b: string) => x >= a && x <= b
function meal(t: Trip): Saving {
  if (!t.plan.length) return cannot('meal', '還沒排每天行程')
  const food = /餐|吃|市場|夜市/, days = t.plan.flatMap((d) => { const noon = d.items.find((i) => food.test(i.title) && between(i.time, '11:00', '14:00')); return noon && noon.onDay.length < 20 ? [{ d, noon, full: d.kind === 'main' && d.items.some((i) => food.test(i.title) && between(i.time, '17:00', '21:30')) }] : [] }), x = days.find((y) => y.full) ?? days[0]
  if (!x) return cannot('meal', '行程裡還沒有午餐')
  return make('meal', `meal:${x.noon.id}`, `第 ${t.plan.indexOf(x.d) + 1} 天的大餐改中午吃`, { ref: LUNCH, calls: [{ name: 'item.update', input: { id: x.noon.id, onDay: [...x.noon.onDay, LUNCH] } }], plus: ['同一家店中午常有便宜的套餐', '晚上也能早點休息'], marks: [{ text: '這是經驗判斷，差多少還沒查到', known: 'none' }] })
}
function ticket(t: Trip): Saving {
  const old = t.members.filter((m) => m.age === 'elder').length, title = '長輩買敬老票，帶身分證', half = (k: 'ticket' | 'move'): Range => { const c = t.costs[k]; return c?.status === 'estimate' ? (perHead(c.range, t.members, t.kidShare[k] ?? 0.6).adult.map((n) => (n * old) / 2) as Range) : [0, 0] }
  const no = !taiwan(t) ? '國外門票的優惠還沒查到' : !old ? '沒有長輩同行' : t.passport !== '台灣' ? '敬老票要台灣的身分證' : !t.start ? '還沒選出發日' : ''
  if (no) return cannot('ticket', no)
  const a = half('ticket'), b = drivers(t) ? [0, 0] as Range : half('move')
  return make('ticket', 'ticket:elder', `${old > 1 ? `${old} 位` : ''}長輩買敬老票`, {
    save: money(a[0], a[1] + b[1]), ref: title, calls: remind(t, title, t.start, '要付全票'), plus: ['滿 65 歲，門票和車票半價', '帶身分證就好'],
    marks: [{ text: '大眾運輸、康樂場所、文教設施半價；中央的館平日免費', known: 'checked', src: src(data.elder) }, { text: '金額用還沒查價的門票和車票估', known: 'estimate' }, { text: '要滿 65 歲', known: 'rule' }],
  })
}

/** 採用過、現在還算數的；換了日期或拿掉提醒，就不再算省到。 */
export function savedNow(t: Trip): Saved[] {
  const on = (s: Saved) => s.way === 'date' ? t.start === s.ref : s.way === 'stay' ? t.offers.some((o) => (o.id === s.ref && o.state !== 'idea') || (o.title === s.ref && !t.offers.some((x) => x !== o && x.slot === o.slot && x.state !== 'idea'))) : s.way === 'meal' ? t.plan.some((d) => d.items.some((i) => i.onDay.includes(s.ref))) : t.start === s.start && t.deadlines.some((d) => d.title === s.ref)
  return t.saved.filter(on)
}
export interface SavingView { board: Board; got: Saved[]; /** 採用過的加起來大概省多少；示範和沒有金額的不算 */ total: Range | null; /** 算不出省多少時說一聲，不猜 */ note: string }
/** 五種都看過；已經採用的拿掉，剩下的才推薦。 */
export function savings(t: Trip, today: string): Saving[] {
  const got = new Set(savedNow(t).map((x) => x.ref))
  return [date(t, today), stay(t), pass(t, today), meal(t), ticket(t)].map((x) => ((x.ref && got.has(x.ref)) || (x.way === 'date' && x.no && got.has(t.start)) ? cannot(x.way, '已經採用了') : x))
}
export function savingView(t: Trip, today: string): SavingView {
  const list = savings(t, today), got = savedNow(t), paid = got.filter((x) => x.save && !x.sim), top = recommend('saving', list).pick, one = list.find((x) => x.id === top), lack = one?.lack, bare = [...new Set(t.stops.filter((s) => s.place === 'other').map((s) => s.name))], b = recommend('saving', list, lack ? { unknown: [lack] } : {})
  return { board: b, got, total: paid.length ? paid.reduce<Range>((a, x) => [a[0] + x.save![0], a[1] + x.save![1]], [0, 0]) : null, note: bare.length ? `${bare.join('、')}還沒有價格資料，能省多少先不估` : one && !one.save ? '能省多少先不估' : list.some((x) => x.way === 'date' && x.save) ? borrowed(t) : '' }
}
