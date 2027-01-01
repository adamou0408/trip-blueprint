import demo from '../data/eats.json'
import { estimate, legsOf } from './estimate'
import { recommend, type Board, type Mark, type Scored } from './best'
import { kmApart } from './review'
import type { Day, Eat, Item, Range, Source, Trip } from './types'

/** 每天的每一餐：附近各種吃法都看過，照同行的人只推薦一個。只用行程和查到的資料，沒查到就說沒查到。 */
export type MealName = '早餐' | '午餐' | '晚餐'
export const EAT_KIND: Record<Eat['kind'], { name: string; icon: string }> = { sit: { name: '坐下來吃', icon: 'food' }, snack: { name: '小吃', icon: 'food' }, store: { name: '超市、超商', icon: 'coin' }, hotel: { name: '住宿附餐', icon: 'stay' } }
const WEEK = '日一二三四五六', MAX_TITLE = 60
const mins = (x: string) => +x.slice(0, 2) * 60 + +x.slice(3, 5)
const wordOf = (x: string) => x.split('：')[0]!

/** 只寫「午餐」這種還沒決定吃什麼的才要推薦；「夜市晚餐」是人已經選好的，不去動。 */
export function mealOf(i: Pick<Item, 'title'>): MealName | null {
  const w = wordOf(i.title), m = w.match(/早餐|午餐|晚餐/)?.[0] as MealName | undefined
  return m && !w.replace(/早餐|午餐|晚餐|退房|附近|簡單|吃|、|和|，|的/g, '').trim() ? m : null
}
export interface Meal { item: Item; day: Day; n: number; name: MealName; /** 星期幾；還沒有日期是 null */ week: number | null }
export const mealsOf = (t: Trip): Meal[] => t.plan.flatMap((day, n) => day.items.flatMap((item) => {
  const name = item.fixed && !pickedOf(t, item.id) ? null : mealOf(item), d = new Date(`${t.start}T00:00:00Z`)
  if (t.start) d.setUTCDate(d.getUTCDate() + n)
  return name ? [{ item, day, n, name, week: t.start ? d.getUTCDay() : null }] : []
}))
export const mealAt = (t: Trip, item: string) => mealsOf(t).find((m) => m.item.id === item)
export const pickedOf = (t: Pick<Trip, 'eats'>, item: string) => t.eats.find((e) => e.item === item && e.state === 'picked')
export const mealField = (item: string) => `meal:${item}`
/** 這一餐屬於哪一站；連住好幾個城市時，餐廳不能跨城市推薦。 */
export function stopAt(t: Trip, n: number) { let at = 0; for (const s of t.stops) { at += s.nights; if (n < at) return s } return t.stops.at(-1) }

export interface Diners { /** 說得出名字的過敏或不能吃 */ avoid: string[]; /** 只寫了會過敏，沒寫對什麼 */ vague: boolean; veg: boolean; kid: boolean; slow: boolean; heads: number }
/** 從每個人的需求整理出吃飯要顧的事；過敏沒寫清楚就說沒寫清楚，不猜。 */
export function dinersOf(t: Pick<Trip, 'members'>): Diners {
  const avoid = new Set<string>(); let vague = false, veg = false
  for (const m of t.members) {
    let bare = false, named = false
    for (const x of m.needs) {
      if (/素/.test(x) && !/不吃素|維生素/.test(x)) { veg = true; continue }
      // 花粉、藥物這類和吃的無關
      if (/過敏/.test(x) && /花粉|塵蟎|貓|狗|藥|盤尼西林|金屬/.test(x)) continue
      const food = /過敏|不耐/.test(x) ? x.replace(/過敏|會|有|對|的|嚴重|[，。、（）()\s]/g, '').replace(/不耐症?/, '') : x.match(/^(?:不能吃|不吃|不敢吃)(.+)$/)?.[1]?.trim()
      if (food) { avoid.add(food.slice(0, 20)); named = true } else if (/過敏|不耐/.test(x)) bare = true
    }
    if (bare && !named) vague = true
  }
  return { avoid: [...avoid], vague, veg, kid: t.members.some((m) => m.age === 'kid'), slow: t.members.some((m) => m.age === 'elder' || m.needs.includes('走不久') || m.needs.includes('要推車')), heads: t.members.length }
}

/** 一個選項照這趟的人看過的結果。no 是不能去的原因；ask 是去之前一定要問的；missing 是沒查到的。 */
export interface Look { no: string[]; ask: string[]; missing: string[]; plus: string[]; cost: Record<string, { n: number; text: string }> }
export type EatIn = Pick<Eat, 'title' | 'kind' | 'price' | 'walk' | 'hours' | 'closed' | 'reserve' | 'veg' | 'kid' | 'elder' | 'avoid' | 'at' | 'note' | 'url'> & { checkedAt?: string; sim?: true; /** 你們自己加在清單裡的 */ wanted?: boolean }
const openAt = (h: [string, string][], at: string) => h.some(([a, b]) => { const x = mins(at), s = mins(a), e = mins(b); return e > s ? x >= s && x < e : x >= s || x < e })
/** 前一個知道位置的景點到這家直線幾公里。 */
function kmFrom(t: Trip, m: Meal, o: EatIn): number | null {
  if (!o.at) return null
  const before = m.day.items.slice(0, m.day.items.indexOf(m.item)).reverse(), spot = before.map((i) => t.spots.find((s) => s.at && i.title.includes(s.name))).find((s) => !!s)
  return spot?.at ? kmApart(spot.at, o.at) : null
}
const low = (o: EatIn) => o.price?.[0] ?? null
function lookAt(t: Trip, m: Meal, d: Diners, o: EatIn, all: EatIn[]): Look {
  const r: Look = { no: [], ask: [], missing: [], plus: [], cost: {} }, put = (k: string, n: number, text: string) => { if (n > 0) r.cost[k] = { n, text } }
  // 查到能避開的一定排在沒查到的前面，再近再便宜都一樣
  for (const a of d.avoid) { const v = o.avoid[a]; if (v === 'no') r.no.push(`避不開${a}`); else if (v === 'yes') r.plus.push(`能避開${a}`); else { r.ask.push(`能不能避開${a}`); put(`a-${a}`, 60, `${a}能不能避開，沒查到`) } }
  if (d.vague) r.ask.push('過敏的東西能不能避開')
  if (d.veg) { if (o.veg === 'no') r.no.push('沒有素食'); else if (o.veg === 'yes') r.plus.push('有素食'); else { r.ask.push('有沒有素食'); put('veg', 30, '有沒有素食，沒查到') } }
  if (m.week !== null && o.closed?.includes(m.week)) r.no.push(`星期${WEEK[m.week]}沒開`)
  if (o.hours && !openAt(o.hours, m.item.time)) r.no.push(`${m.item.time} 沒開`)
  else if (!o.hours || (m.week !== null && !o.closed)) { r.missing.push('營業時間'); put('open', 1, '營業時間沒查到') }
  if (d.kid) { if (o.kid === 'yes') r.plus.push('適合小孩'); else if (o.kid === 'no') put('kid', 3, '不適合小孩'); else put('kid', 0.5, '適不適合小孩，沒查到') }
  if (d.slow) { if (o.elder === 'yes') r.plus.push('長輩好坐'); else if (o.elder === 'no') put('elder', 3, '沒有好坐的位子'); else put('elder', 0.5, '好不好坐，沒查到') }
  const km = o.walk === null ? kmFrom(t, m, o) : null, walk = o.walk ?? (km === null ? null : km * 15)
  if (walk === null) { r.missing.push('走多遠'); put('far', 1.5, '多遠沒查到') }
  else { put('far', Math.min(8, (walk / 5) * (d.slow ? 1.6 : 1)), km === null ? `要走 ${walk} 分鐘` : `直線 ${km.toFixed(1)} 公里`); if (walk <= 6) r.plus.push(walk === 0 ? '不用走' : km === null ? `走 ${walk} 分鐘` : '很近') }
  const prices = all.map(low).filter((x) => x !== null), min = Math.min(...prices), max = Math.max(...prices), p = low(o)
  if (p === null) { r.missing.push('價格'); put('price', 1, '價格沒查到') }
  else if (max > min) { put('price', ((p - min) / Math.max(min, 1)) * 1.5, `貴 ${(p - min).toLocaleString('en-US')} 元`); if (p === min) r.plus.push('最便宜') }
  if (o.reserve === 'need') put('reserve', 1, '要先訂位')
  // 出門玩，能坐下來吃就不先推超商；早餐影響小
  if (o.kind === 'store') put('kind', m.name === '早餐' ? 1 : 3, '趕時間再用')
  if (o.kind === 'snack' && m.name === '晚餐' && (d.kid || d.slow)) put('kind', 1, '晚上帶小孩長輩比較累')
  if (!o.wanted && all.some((x) => x.wanted)) put('wanted', 4, '不是你們自己加的')
  if (o.wanted) r.plus.unshift('你們想吃的')
  return r
}
const total = (l: Look) => Object.values(l.cost).reduce((n, c) => n + c.n, 0)

const source = (o: EatIn): Source | undefined => (o.url && o.checkedAt && !o.sim ? { title: o.title, url: o.url, checkedAt: o.checkedAt } : undefined)
/** 這一餐的推薦，用共用的「推薦一個」格式。每次照現在的人和日期重算，所以補了過敏、改了日期馬上就不一樣。 */
export function mealBoard(t: Trip, m: Meal, list: EatIn[]): Board & { /** 推薦的那家，去之前一定要先問的 */ ask: string[] } {
  const d = dinersOf(t), looks = list.map((o) => lookAt(t, m, d, o, list)), ok = looks.filter((l) => !l.no.length).sort((a, b) => total(a) - total(b)), best = ok[0]
  const behind = (l: Look) => Object.entries(l.cost).map(([k, c]) => ({ gain: c.n - (best?.cost[k]?.n ?? 0), text: c.text })).filter((x) => x.gain > 0.2).sort((a, b) => b.gain - a.gain).slice(0, 2).map((x) => x.text).join('，')
  const scored = list.map((o, n): Scored => {
    const l = looks[n]!, src = source(o), minus = l === best ? '' : behind(l)
    // 沒選的只留特色和沒查到的過敏，原因已經寫在上面那一句
    const marks: Mark[] = [...(l === best ? l.plus.map((text): Mark => ({ text, known: src ? 'checked' : 'rule', tone: 'good', ...(src ? { src } : {}) })) : []), ...[...l.ask, ...(l === best ? l.missing : [])].map((text): Mark => ({ text, known: 'none', tone: 'bad' })), ...(o.note ? [{ text: o.note.slice(0, 60), known: 'rule', ...(src && l !== best ? { src } : {}) } as Mark] : [])]
    return { id: String(n), name: o.title, no: l.no.join('、'), price: o.price, mins: o.walk === null ? null : [o.walk, o.walk], known: src ? 'checked' : o.price || o.walk !== null ? 'estimate' : 'none', marks: marks.slice(0, 8), score: -total(l), plus: l.plus, minus: minus ? [minus] : [] }
  })
  const ask = best?.ask ?? []
  return { ...recommend(`meal:${m.item.id}`, scored, { unknown: [...ask, ...(best?.missing ?? [])], ...(list.some((o) => o.sim) ? { sim: true as const } : {}) }), ask }
}
/** 選好之後條件又變了：日期改了那天沒開、有人補了過敏。 */
export const mealTrouble = (t: Trip, m: Meal, o: Eat): string[] => lookAt(t, m, dinersOf(t), o, [o]).no
/** 選好了但還沒問清楚的。 */
export const mealAsk = (t: Trip, m: Meal, o: Eat): string[] => lookAt(t, m, dinersOf(t), o, [o]).ask

const fit = (s: string) => s.slice(0, MAX_TITLE)
/** 分享時拿掉，不讓別人看到誰不能吃什麼。 */
export const PRIVATE_LINE = /^(先問|點餐先說)：/
/** 選一家：名字寫進那一餐，要訂位、要先問的變成出門前的準備；換掉時一起拿掉。 */
export function chooseEat(t: Trip, m: Meal, o: Eat) {
  const i = m.item, d = dinersOf(t), look = lookAt(t, m, d, o, [o])
  const list = t.eats.filter((e) => e.item === i.id), name = o.title
  // 第二順位當備案；還要先問的不放，客滿時才不用再煩惱
  const next = mealBoard(t, m, list).options.filter((x) => !x.no).map((x) => list[+x.id]!).find((e) => e !== o && !lookAt(t, m, d, e, [e]).ask.length)
  const base = wordOf(i.title), had = new Set([...i.prep, ...i.onDay])
  const prep = [o.reserve === 'need' ? `訂位：${name}，${d.heads} 人` : '', ...look.ask.map((x) => `先問：${name}${x}`), look.missing.includes('營業時間') && !o.sim ? `查${name}那天有沒有開` : ''].filter(Boolean).map(fit).filter((x) => !had.has(x)).slice(0, Math.max(0, 20 - i.prep.length))
  const onDay = d.avoid.map((x) => fit(`點餐先說：不能吃${x}`)).filter((x) => !had.has(x)).slice(0, Math.max(0, 20 - i.onDay.length))
  const backup = !i.backup && next ? fit(`${base}：${next.title}`) : ''
  // 店選好了，範本裡「選好兩家店」就不用再做
  const cut = i.prep.filter((x) => /^[選找]好.*(店|餐廳)$/.test(x))
  o.state = 'picked'
  o.did = { title: fit(`${base.replace(/附近|簡單|吃|的/g, '')}：${name}`), base: i.title, cut, prep, onDay, backup, ...(o.price && !o.sim ? { paid: o.price[1], had: i.cost.food ?? null } : {}) }
  i.title = o.did.title; i.prep = [...i.prep.filter((x) => !cut.includes(x)), ...prep]; i.onDay = [...i.onDay, ...onDay]
  if (backup) i.backup = backup
  if (o.did.paid !== undefined) i.cost = { ...i.cost, food: o.did.paid }
}
/** 收回選擇：只收回選的時候加上去的；人後來自己改的留著。回傳準備事項有沒有變。 */
export function releaseEat(t: Trip, o: Eat): boolean {
  const i = t.plan.flatMap((d) => d.items).find((x) => x.id === o.item), x = o.did, n = i?.prep.length
  o.state = 'idea'; delete o.did
  if (!i || !x) return false
  if (i.title === x.title) i.title = x.base
  i.prep = [...x.cut.filter((p) => !i.prep.includes(p)), ...i.prep.filter((p) => !x.prep.includes(p))]; i.onDay = i.onDay.filter((p) => !x.onDay.includes(p))
  if (x.backup && i.backup === x.backup) i.backup = ''
  if (x.paid !== undefined && i.cost.food === x.paid) { const { food: _f, ...rest } = i.cost; i.cost = x.had === null || x.had === undefined ? rest : { ...rest, food: x.had } }
  return n !== i.prep.length || x.cut.length > 0
}
/** 那一餐被拿掉、或人自己改成別的，跟著收掉。回傳準備事項變了的那幾件。 */
export function tidyEats(t: Trip): string[] {
  if (!t.eats.length && !t.drafts.some((d) => d.field.startsWith('meal:'))) return []
  const items = new Map(t.plan.flatMap((d) => d.items.map((i) => [i.id, i] as const))), out: string[] = []
  if (t.eats.some((e) => !items.has(e.item))) t.eats = t.eats.filter((e) => items.has(e.item))
  for (const e of t.eats) if (e.state === 'picked' && !items.get(e.item)!.title.includes(e.did?.title ?? e.title) && releaseEat(t, e)) out.push(e.item)
  const gone = (f: string) => { const i = f.startsWith('meal:') ? items.get(f.slice(5)) : null; return i === undefined || (!!i && !mealOf(i)) }
  if (t.drafts.some((d) => gone(d.field))) t.drafts = t.drafts.filter((d) => !gone(d.field))
  return out
}

export type EatAdd = Partial<Omit<EatIn, 'wanted' | 'checkedAt'>> & { item: string; title: string; kind: Eat['kind'] }
/** 草稿裡只寫了查到的，其他補成「沒查到」。 */
export const fillEat = (t: Trip, x: EatAdd, checkedAt = ''): EatIn => wantedIn(t, { price: null, walk: null, hours: null, closed: null, reserve: '', veg: '', kid: '', elder: '', avoid: {}, note: '', url: '', checkedAt, ...x })
export const wantedIn = <T extends EatIn>(t: Trip, o: T): T => (t.spots.some((s) => s.type === 'food' && s.name === o.title) ? { ...o, wanted: true } : o)
const GENERIC = demo as unknown as Record<string, Record<MealName, [string, Eat['kind'], number | null, number, string][][]>>
/** 示範選項：店名是虛構的，價格從吃飯的估計拆出來，不會算進花費。過敏和素食不示範，一律說沒查到。 */
export function demoEats(t: Trip, m: Meal): EatAdd[] {
  const stop = stopAt(t, m.n), sets = (GENERIC[stop?.place ?? ''] ?? GENERIC.other!)[m.name], list = sets[m.n % sets.length]!
  const food = estimate(legsOf(t), t.members, t.kidShare)?.food, r = (n: number) => Math.max(50, Math.round(n / 50) * 50)
  const price = (k: number | null): Range | null => (food && k !== null ? [r((food[0] / t.days / 3) * k), r((food[0] / t.days / 3) * k * 1.3)] : null)
  const wanted = t.spots.filter((s) => s.type === 'food' && t.stops.length === 1 && !t.plan.some((d) => d.items.some((i) => i.title.includes(s.name)))).slice(0, 2)
  return [...wanted.map((s): EatAdd => ({ item: m.item.id, title: s.name, kind: 'sit', note: s.note.slice(0, 120), closed: s.closed ?? null, ...(s.at ? { at: s.at } : {}) })),
    ...list.map(([title, kind, k, walk, note]): EatAdd => ({ item: m.item.id, title, kind, price: price(k), walk, note, reserve: /訂位/.test(note) ? 'need' : 'no', kid: /兒童椅|推車/.test(note) ? 'yes' : /站著|沒有座位|沒有固定座位|人多/.test(note) ? 'no' : '', elder: /站著|沒有座位|沒有固定座位|座位少/.test(note) ? 'no' : kind === 'sit' || /座位|桌子/.test(note) ? 'yes' : '', sim: true }))]
}
/** 給 AI 看的：這一餐要照顧誰、什麼時候、從哪裡過去。 */
export function mealFormat(t: Trip, m: Meal): string {
  const d = dinersOf(t), before = m.day.items[m.day.items.indexOf(m.item) - 1], stop = stopAt(t, m.n)
  return `item 填 ${m.item.id}。${m.week === null ? '' : `星期${WEEK[m.week]} `}${m.item.time}，${stop?.name ?? ''}${before ? `，前一站是「${before.title}」` : ''}，${d.heads} 人。餐廳、小吃、超市或便利商店、住宿附餐都看過，交三到五個差別清楚的；推薦哪一個由系統照同行的人算。price 是全部人的台幣總額 [低, 高]，walk 是從前一站走幾分鐘，hours 是當天營業時段 [["11:00","14:00"]]，closed 是公休（0 是星期日；天天開填空陣列），reserve 填 need 或 no，kid 是適不適合小孩，elder 是有沒有好坐的位子，veg 是有沒有素食，都填 yes 或 no${d.avoid.length ? `。avoid 一定要查：${d.avoid.map((a) => `"${a}"`).join('、')} 各填 yes（店家有寫能避開）或 no（避不開）` : ''}${d.vague ? '。有人會過敏但沒寫對什麼，note 寫店家有沒有過敏標示' : ''}。沒查到的欄位不要填，過敏絕對不能猜。note 一句話寫特色，不抄評論文字，不寫星等`
}
