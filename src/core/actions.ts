import { z } from 'zod'
import { diff, revert } from './diff'
import { compare, estimate, legsOf, relax } from './estimate'
import { DUTY, mineOf } from './duty'
import { chooseEat, mealAt, mealBoard, mealsOf, mealTrouble, pickedOf, releaseEat, tidyEats, wantedIn } from './eat'
import { entryKey, HOME_PASSPORT } from './entry'
import { factName, fieldsOf, specOf } from './spec'
import { monthOf } from './wishes'
import { hopeList, hopeState, hopeTitle, LEVEL_NAME, mustLeft, unplaced, urlIn } from './hopes'
import { OTHER, PLACES, PLACES_BASIS, PLACES_CHECKED_AT, placeOf } from './places'
import { overviewOf } from './overview'
import { scaffold } from './scaffold'
import { plansFor } from './planb'
import { nowOf } from './road'
import { askFor } from './weather'
import { CARE, CARES, isOff, oldCares } from './cares'
import { review, reviewGaps } from './review'
import { versus } from './versus'
import { whereBoard } from './where'
import { isWholeCountry, landOf } from './cities'
import { chosenOf, noCodes, OFFER_BASIS, offerCost, openSlots, slotsOf, suggested } from './book'
import { COST_NAME, WISH_WORD } from './words'
import { MAX_DRAFTS } from './ids'
import { shareOf } from './share'
import { isLogi, isMeal, isVague } from './pace'
import { asideOf, isSortField, sortField } from './sort'
import { boardError, pickOf } from './best'
import { kindOf, topicAt } from './topics'
import { savings, savingView } from './saving'
import { driveAsk, LEG_RIDES, rideBoard, type Ride } from './ride'
import { budget, range, statusOf } from './status'
import { checksFor, isMust, LATEST_TEMPLATE, mustOpen, OPEN_STATIONS, openChecks, prepChecks, stationName as nameOf, STATIONS, templateOf } from './template'
import type { Age, Call, Care, CareSet, Change, Draft, LogEntry, Member, Role, StationId, Trip, Via, Wish } from './types'

/**
 * 功能清單：畫面按鈕和 AI 都只能透過這裡讀寫行程。
 * read  查詢，直接回答
 * write 可復原的修改；AI 要先列出差異，人確認後才執行
 * draft 只放進「等人決定」的草稿，行程不變；AI 可以直接做
 * human 只能由人在畫面上操作（邀請、分享、匯出、定案、採用草稿），AI 看不到也叫不動
 */
export type Level = 'read' | 'write' | 'draft' | 'human'
export interface Actor { id: string; name: string; role: Role }
export interface Ctx { actor: Actor; via: Via; now: () => string; newId: () => string }
export class ActionError extends Error {
  constructor(public code: 'unknown' | 'forbidden' | 'invalid' | 'confirm' | 'stale' | 'blocked', message: string) { super(message) }
}
interface Action<S extends z.ZodType = z.ZodType> {
  title: string
  level: Level
  roles: Role[]
  input: S
  /** 定案後大家還能做的事：回覆、討論、許願、打勾、旅途中做完 */
  always?: true
  /** 整份換掉的欄位；別人剛改過同一欄，就請人先看一下，不直接蓋掉 */
  whole?: (input: z.output<S>) => (keyof Trip)[]
  /** 直接修改傳入的副本；回傳給人看的一句話，或查詢結果 */
  run(trip: Trip, input: z.output<S>, ctx: Ctx): unknown
}
const def = <S extends z.ZodType>(a: Action<S>) => a as unknown as Action

const P: Role[] = ['planner']
/** 一起去的人都能編 */
const PC: Role[] = ['planner', 'companion']
const ALL: Role[] = ['planner', 'companion', 'viewer']

const text = (max = 200) => z.string().trim().max(max)
const name = text(60).min(1)
const count = (max: number) => z.number().int().min(0).max(max)
const money = z.number().min(0).max(100_000_000)
const date = z.union([z.literal(''), z.iso.date()])
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
/** 以前的「日期與路線」就是現在的「去哪裡」 */
const station = z.enum(['route', ...OPEN_STATIONS] as [StationId, ...StationId[]]).transform((x): StationId => (x === 'route' ? 'pick' : x))
const costKey = z.enum(['food', 'wear', 'stay', 'move', 'ticket', 'other'])
const care = z.enum(CARES as [Care, ...Care[]])
const costs = z.partialRecord(costKey, money)
const wish = z.enum(['food', 'city', 'culture', 'nature', 'sea', 'snow', 'park', 'animal', 'spa'])
const placeId = z.enum(PLACES.map((p) => p.id) as [string, ...string[]]), stopPlace = z.enum([OTHER.id, ...PLACES.map((p) => p.id)])
const dayKind = z.enum(['move', 'main', 'easy', 'rest'])
const level = z.enum(['must', 'want', 'ref'])
const none = z.object({})
const day = z.iso.date()
const source = z.object({ title: text(80).min(1), url: z.url({ protocol: /^https$/ }).max(500), checkedAt: day })
const span = z.tuple([money, money]).refine(([a, b]) => a <= b)
const known = z.enum(['checked', 'rule', 'estimate', 'none'])
/** 「推薦一個」的格式，說明在 best.ts */
const board = z.object({
  topic: z.string().max(80), pick: z.string().max(60), unknown: z.array(text(60)).max(8).default([]), sim: z.literal(true).optional(),
  options: z.array(z.object({
    id: z.string().min(1).max(60), name, why: text(80).min(1), no: text(60).default(''), price: span.nullable().default(null), per: text(10).optional(), save: span.nullable().optional(), mins: span.nullable().default(null), known: known.default('none'),
    marks: z.array(z.object({ text: text(60).min(1), known, tone: z.enum(['good', 'bad']).optional(), src: source.optional() })).max(8).default([]),
  })).min(1).max(12),
})
/** 草稿裡一次最多幾個；行程一整份算一個 */
const callIn = z.object({ name: z.string().max(40), input: z.unknown() })
/** 公休和位置，查到才寫 */
const spotFacts = { near: z.string().max(60).optional(), closed: z.array(z.number().int().min(0).max(6)).max(7).optional(), at: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).optional() }
const yesNo = z.enum(['yes', 'no', '']).default('')
const itemFields = {
  time, title: name, why: text(), cost: costs, prep: z.array(name).max(20), onDay: z.array(name).max(20), backup: text(), fixed: z.boolean(),
}
const STATUS_NAME = { estimate: '估計', checked: '已查價', booked: '已訂', actual: '實際' }
export { COST_NAME } from './words'
export const AGE_NAME = { adult: '大人', elder: '長輩', kid: '小孩' }

function find<T extends { id: string }>(list: T[], id: string, what: string): T {
  const x = list.find((i) => i.id === id)
  if (!x) throw new ActionError('invalid', `找不到這個${what}`)
  return x
}
/** 前面改了，後面已確認的站要重新確認。 */
function touch(trip: Trip, from: StationId) {
  for (const s of STATIONS.slice(STATIONS.indexOf(from))) if (trip.steps[s].status === 'done') trip.steps[s] = { status: 'recheck' }
  for (const r of Object.values(trip.replies)) r.stale = true
  // 日期、路線、人數變了，照舊條件查的班次和住宿不能再採用
  if (from === 'pick' || from === 'route') trip.drafts = trip.drafts.filter((d) => !d.field.startsWith('offer:'))
  if (from === 'pick' || from === 'route' || from === 'needs') trip.drafts = trip.drafts.filter((d) => d.field !== 'ride')
}
/** 還沒查價的項目依最新條件重算；查過或訂好的不動。 */
function reestimate(trip: Trip) {
  const est = trip.stops.length ? estimate(legsOf(trip), trip.members, trip.kidShare) : null
  for (const k of costKey.options) {
    if (trip.costs[k] && trip.costs[k].status !== 'estimate' && trip.costs[k].basis !== OFFER_BASIS) continue
    const r = est?.[k], got = offerCost(trip, k, r)
    if (got) { trip.costs[k] = { ...got, checkedAt: trip.offers.map((o) => o.checkedAt).sort().at(-1) ?? '' }; continue }
    if (r) trip.costs[k] = { range: r, status: 'estimate', basis: PLACES_BASIS, source: '', checkedAt: PLACES_CHECKED_AT }
    else delete trip.costs[k]
  }
}
function slotOf(t: Trip, id: string) { const s = slotsOf(t).find((x) => x.id === id); if (!s) throw new ActionError('invalid', '路線裡沒有這一段了'); return s }
/** 一段只選一個；訂好的不會被默默換掉。 */
function unpick(t: Trip, slot: string) {
  const o = chosenOf(t, slot)
  if (o?.state === 'booked') throw new ActionError('blocked', '這一段已經訂好了，先拿掉再換')
  if (o) o.state = 'idea'
}
/** 分段選了，就用分段的價格算，不再用以前手填的總額。 */
function recost(t: Trip, k: 'move' | 'stay') { if (offerCost(t, k, undefined) || t.costs[k]?.basis === OFFER_BASIS) delete t.costs[k]; reestimate(t) }
/** 長輩和小孩常見的需求先猜一個，畫面會標明是猜的。過敏和用藥不猜。 */
const GUESS: Record<Age, { needs: string[]; guessed?: string[] }> = { adult: { needs: [] }, elder: { needs: ['走不久'], guessed: ['走不久'] }, kid: { needs: ['要午睡'], guessed: ['要午睡'] } }
function resize(trip: Trip, want: { adult: number; elder: number; kid: number }, ctx: Ctx) {
  // 拿掉一個人，他的連結也會失效，所以只有開團的人能做
  if (ctx.actor.role !== 'planner' && (['adult', 'elder', 'kid'] as const).some((a) => want[a] < trip.members.filter((m) => m.age === a).length)) throw new ActionError('forbidden', '拿掉旅伴要請開團的人')
  const next: Member[] = []
  for (const age of ['adult', 'elder', 'kid'] as const) {
    const have = trip.members.filter((m) => m.age === age)
    for (let i = 0; i < want[age]; i++) next.push(have[i] ?? { id: ctx.newId(), name: `${AGE_NAME[age]} ${i + 1}`, age, ...GUESS[age] })
  }
  trip.members = next
  const ids = new Set(next.map((m) => m.id))
  for (const m of [trip.votes, trip.invited, trip.replies, trip.watch]) for (const k of Object.keys(m)) if (!ids.has(k)) delete m[k]
}
const whoami = (t: Trip, ctx: Ctx): Member => t.members.find((m) => m.id === ctx.actor.id) ?? t.members[0]!
export const watchOf = (t: Trip, member: string): CareSet => t.watch[member] ?? {}
/** 討論針對的東西叫什麼；已經拿掉就是 null。 */
export function topicOf(t: Trip, id: string): string | null {
  const d = t.plan.findIndex((x) => x.id === id)
  if (d >= 0) return `第 ${d + 1} 天`
  return t.plan.flatMap((x) => x.items).find((x) => x.id === id)?.title ?? t.spots.find((x) => x.id === id)?.name ?? PLACES.find((p) => p.id === id)?.name ?? null
}
/** 家人只能替自己回答；沒指定就是自己。 */
function self(t: Trip, id: string | undefined, ctx: Ctx): Member {
  const m = find(t.members, id ?? ctx.actor.id, '旅伴')
  if (ctx.actor.role !== 'planner' && ctx.actor.id !== m.id) throw new ActionError('forbidden', '只能替自己回答')
  return m
}
/** 依條件打開檢查組；人可以再自己調整。 */
function suggestGroups(trip: Trip) {
  const set = new Set(trip.groups)
  const on = (id: string, yes: boolean) => (yes ? set.add(id) : set.delete(id))
  on('abroad', trip.stops.some((s) => s.place !== 'taiwan'))
  on('cities', trip.stops.length > 1)
  on('long', trip.days > 5)
  on('care', trip.members.some((m) => m.age !== 'adult'))
  if (trip.stops.some((s) => s.place === 'dolomites' || s.place === 'switzerland')) set.add('mountain')
  trip.groups = templateOf(trip.template).groups.map((g) => g.id).filter((g) => set.has(g))
}
const dayAt = (trip: Trip, id: string) => find(trip.plan, id, '日子')
function itemAt(trip: Trip, id: string) {
  for (const d of trip.plan) { const i = d.items.find((x) => x.id === id); if (i) return { day: d, item: i } }
  throw new ActionError('invalid', '找不到這件事')
}
/** 換掉檢查文字時清掉舊的勾，避免沒做的事顯示已完成。 */
function clearItemChecks(trip: Trip, id: string) {
  for (const k of Object.keys(trip.checks)) if (k.startsWith(`${id}.`)) delete trip.checks[k]
}
/** 一餐只選一家。選了不用把每日行程再確認一次；出發前多了要訂位、要先問的，才請人再看出門前那一步。 */
function pickEat(t: Trip, id: string, sure: boolean, ctx: Ctx) {
  const o = find(t.eats, id, '選項'), m = mealAt(t, o.item), was = pickedOf(t, o.item)
  if (!m) throw new ActionError('invalid', '這一餐已經不在，或已經訂好了')
  if (was === o) throw new ActionError('invalid', '已經選這家了')
  const bad = mealTrouble(t, m, o)
  if (bad.length && !sure) throw new ActionError('blocked', `${o.title}不行：${bad.join('、')}`)
  if (was && releaseEat(t, was)) clearItemChecks(t, o.item)
  chooseEat(t, m, o)
  if (o.did!.cut.length) clearItemChecks(t, o.item)
  if (o.did!.prep.length && t.steps.ready.status === 'done' && !(t.start && ctx.now().slice(0, 10) >= t.start)) touch(t, 'ready')
  return { m, o }
}
const byTime = (a: { time: string }, b: { time: string }) => a.time.localeCompare(b.time)

export const ACTIONS: Record<string, Action> = {
  // ── 查詢 ──
  'trip.status': def({ title: '現在狀況如何', level: 'read', roles: ALL, input: none, run: (t) => statusOf(t) }),
  'trip.overview': def({ title: '旅遊導圖：整趟一次看完', level: 'read', roles: PC, input: none, run: (t) => overviewOf(t) }),
  'trip.budget': def({ title: '大概花多少', level: 'read', roles: ALL, input: none, run: (t) => budget(t) }),
  'trip.open': def({
    title: '還有什麼沒確認', level: 'read', roles: ALL, input: z.object({ station: station.optional() }),
    run: (t, i) => (i.station ? [i.station] : OPEN_STATIONS).map((s) => ({ station: s, checks: openChecks(t, s).map((c) => ({ id: c.id, text: c.text })) })).filter((x) => x.checks.length),
  }),
  'trip.day': def({
    title: '看某一天的行程', level: 'read', roles: ALL, input: z.object({ day: z.number().int().min(1).max(60) }),
    run: (t, i) => { const d = t.plan[i.day - 1]; if (!d) throw new ActionError('invalid', `還沒有第 ${i.day} 天`); return d },
  }),
  'trip.history': def({
    title: '改過什麼', level: 'read', roles: PC, input: z.object({ limit: z.number().int().min(1).max(100).default(20) }),
    run: (t, i) => t.log.slice(-i.limit).reverse().map(({ changes: _, ...l }) => l),
  }),
  'trip.now': def({
    title: '下一件事是什麼', level: 'read', roles: ALL, input: z.object({ at: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d/) }), run: (t, i) => nowOf(t, i.at),
  }),
  'trip.weather': def({ title: '某一天要查哪裡的天氣', level: 'read', roles: ALL, input: z.object({ day: z.number().int().min(1).max(60) }), run: (t, i) => askFor(t, i.day) }),
  'trip.planb': def({
    title: '下雨了或累了，怎麼改', level: 'read', roles: PC,
    input: z.object({ at: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d/), why: z.enum(['rain', 'tired']), /** 查到的預報，一天一筆 */ sky: z.array(z.object({ date: day, sky: z.enum(['sun', 'cloud', 'rain', 'snow', 'storm']), low: z.number(), high: z.number(), wet: z.object({ from: time, to: time }).nullable() })).max(16).default([]) }),
    run: (t, i) => plansFor(t, i.at, i.why, i.sky),
  }),
  'places.compare': def({
    title: '比較去哪裡', level: 'read', roles: ALL, input: z.object({ budget: money.nullable().default(null) }),
    run(t, i, ctx) {
      const ask = { ...t, cap: i.budget ?? t.cap }, me = whoami(t, ctx), mine = watchOf(t, me.id)
      // 我關掉、別人沒關的，也帶出來，討論時才不會漏
      const others = t.members.filter((m) => m.id !== me.id && (t.invited[m.id] || t.watch[m.id])).map((m) => ({ name: m.name, list: new Map(compare(ask, watchOf(t, m.id)).map((c) => [c.place.id, c.flags.filter((f) => isOff(f.care, mine))])) }))
      return compare(ask, mine).map((c) => ({ ...c, theirs: others.flatMap((o) => o.list.get(c.place.id)!.map((f) => ({ name: o.name, ...f }))) }))
    },
  }),

  'places.best': def({
    title: '去哪裡：全部看過，只推薦一個', level: 'read', roles: ALL, input: z.object({ places: z.array(placeId).min(1).max(20).optional() }),
    run: (t, i, ctx) => whereBoard(t, watchOf(t, whoami(t, ctx).id), i.places),
  }),
  'places.versus': def({
    title: '兩三個地方並排比', level: 'read', roles: ALL, input: z.object({ places: z.array(placeId).min(1).max(3).optional() }),
    run(t, i, ctx) { const set = watchOf(t, whoami(t, ctx).id), all = compare(t, set), ids = i.places ?? t.shortlist; return versus(t, ids.flatMap((id) => all.filter((c) => c.place.id === id)), set) },
  }),
  'places.relax': def({ title: '沒有全部符合的，要放寬哪一樣', level: 'read', roles: ALL, input: none, run: (t) => relax(t) }),

  'hope.list': def({ title: '許願和參考來源，排進去了沒', level: 'read', roles: PC, input: none, run: (t) => hopeList(t) }),
  'plan.unplaced': def({ title: '還有什麼沒排進行程', level: 'read', roles: PC, input: none, run: (t) => unplaced(t) }),

  // ── 許願和參考 ──
  'hope.add': def({
    title: '許願或加參考來源', always: true, level: 'write', roles: PC,
    input: z.object({ text: text(2000).default(''), shot: z.string().regex(/^[\w-]{0,40}$/).default(''), level: level.default('want'), /** 從哪個來源整理出來的 */ from: z.string().max(60).default(''), quote: text(80).default(''), type: z.enum(['sight', 'food']).optional(), sim: z.literal(true).optional() }),
    run(t, i, ctx) {
      if (!i.text && !i.shot) throw new ActionError('invalid', '先說一句話、貼連結或放截圖')
      if (i.level === 'must' && t.settled && ctx.actor.role !== 'planner') throw new ActionError('forbidden', '已經定案，先放「想要」')
      if (t.hopes.length >= 200) throw new ActionError('invalid', '最多 200 個，先整理一下')
      if (i.from) {
        find(t.hopes, i.from, '來源')
        // 清單裡已經有的不重複放，也不改人標好的重要程度
        const same = t.hopes.find((h) => h.text === i.text)
        if (same) return `已經有：${hopeTitle(same)}`
      }
      const url = urlIn(i.text)
      t.hopes.push({ id: ctx.newId(), kind: i.shot ? 'shot' : url ? 'link' : 'hint', text: i.text, url, shot: i.shot, level: i.level, by: ctx.actor.name, at: ctx.now(), done: false, ...(i.from ? { from: i.from } : {}), ...(i.quote ? { quote: noCodes(i.quote) } : {}), ...(i.type ? { type: i.type } : {}), ...(i.sim ? { sim: i.sim } : {}) })
      if (i.level === 'must') touch(t, 'daily')
      return `${LEVEL_NAME[i.level]}：${hopeTitle(t.hopes.at(-1)!)}`
    },
  }),
  'hope.update': def({
    title: '改許願的重要程度', level: 'write', roles: PC, input: z.object({ id: z.string(), text: text(2000).optional(), level: level.optional(), done: z.boolean().optional() }),
    run(t, { id, ...i }) {
      const h = find(t.hopes, id, '願望')
      if (i.text === '' && !h.shot) throw new ActionError('invalid', '內容不能空白')
      Object.assign(h, i)
      if (i.text !== undefined) { delete h.sorted; h.url = urlIn(i.text); if (!h.shot) h.kind = h.url ? 'link' : 'hint' }
      if (h.level === 'must' && hopeState(t, h) !== 'placed') touch(t, 'daily')
      return `${LEVEL_NAME[h.level]}：${hopeTitle(h)}${h.done ? '（已滿足）' : ''}`
    },
  }),
  'hope.pick': def({
    title: '從參考來源挑出景點', level: 'write', roles: PC, input: z.object({ id: z.string(), name, type: z.enum(['sight', 'food']).default('sight') }),
    run(t, i, ctx) {
      const h = find(t.hopes, i.id, '願望')
      if (t.spots.some((s) => s.name === i.name)) throw new ActionError('invalid', `${i.name}已經在清單裡`)
      t.spots.push({ id: ctx.newId(), name: i.name, type: i.type, kind: h.level === 'must' ? 'must' : 'maybe', rain: false, note: asideOf(h.quote), from: h.id })
      touch(t, 'sights')
      return `加入${i.name}`
    },
  }),
  'hope.remove': def({
    title: '拿掉願望', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) { const h = find(t.hopes, i.id, '願望'); t.hopes = t.hopes.filter((x) => x !== h); t.drafts = t.drafts.filter((d) => d.field !== sortField(h.id)); return `拿掉：${hopeTitle(h)}` },
  }),

  // ── 挑國家 ──
  'trip.setBasics': def({
    title: '誰去、幾天、想要什麼', level: 'write', roles: PC, whole: (i) => (i.wishes ? ['wishes'] : []),
    input: z.object({ adult: count(30), elder: count(20), kid: count(30), days: z.number().int().min(1).max(60), wishes: z.array(wish).max(3), month: z.number().int().min(1).max(12).nullable(), /** 說得出是誰的需求，先帶入，標成猜的 */ needs: z.array(z.object({ age: z.enum(['adult', 'elder', 'kid']), need: z.enum(['走不久', '要午睡', '怕曬', '會暈車', '吃素', '要推車']), as: name.optional() })).max(12) }).partial(),
    run(t, i, ctx) {
      const have = { adult: 0, elder: 0, kid: 0 }
      for (const m of t.members) have[m.age]++
      const want = { adult: i.adult ?? have.adult, elder: i.elder ?? have.elder, kid: i.kid ?? have.kid }
      if (want.adult + want.elder < 1) throw new ActionError('invalid', '至少要有一位大人或長輩')
      resize(t, want, ctx)
      const heard = (i.needs ?? []).flatMap((n) => {
        const same = t.members.filter((m) => m.age === n.age), m = same.find((x) => x.name === n.as) ?? same.find((x) => x.name.startsWith(AGE_NAME[n.age])) ?? same[0]
        if (!m || m.needs.includes(n.need)) return []
        if (n.as && m.name.startsWith(AGE_NAME[n.age])) m.name = n.as
        m.needs.push(n.need); m.guessed = [...(m.guessed ?? []), n.need]
        return [`${m.name}${n.need}`]
      })
      if (i.days && i.days !== t.days) {
        t.days = i.days
        // 晚數跟著天數走，差額放在最後一站
        const last = t.stops.at(-1)
        if (last) last.nights = Math.max(0, i.days - 1 - t.stops.slice(0, -1).reduce((n, s) => n + s.nights, 0))
      }
      if (i.wishes) t.wishes = [...new Set(i.wishes)]
      if (i.month !== undefined) t.month = i.month
      suggestGroups(t); reestimate(t); touch(t, Object.keys(i).every((k) => k === 'needs') ? 'needs' : 'pick')
      return [`${t.members.length} 人、${t.days} 天`, ...heard].join('、')
    },
  }),
  'trip.setCares': def({
    title: '哪些事要提醒我、最多飛多久', level: 'write', roles: PC, input: z.object({ /** null 回到預設；auto 讓系統自己判斷 */ watch: z.partialRecord(care, z.enum(['must', 'off', 'auto'])).nullable(), maxHours: z.number().min(0).max(40).nullable() }).partial(),
    run(t, i, ctx) {
      const me = whoami(t, ctx), said: string[] = []
      if (i.watch === null) { delete t.watch[me.id]; said.push('黃燈回到預設') }
      for (const [k, v] of Object.entries(i.watch ?? {}) as [Care, 'must' | 'off' | 'auto'][]) {
        if (v === 'off' && CARE[k].hard) throw new ActionError('invalid', `「${CARE[k].name}」漏了就走不成，不能關`)
        const set = { ...t.watch[me.id] }
        if (v === 'auto') delete set[k]; else set[k] = v
        if (Object.keys(set).length) t.watch[me.id] = set; else delete t.watch[me.id]
        said.push(`${me.name}：${CARE[k].name}${v === 'must' ? '一定要提醒' : v === 'off' ? '不用提醒' : '照預設'}`)
      }
      if (i.maxHours !== undefined) { t.maxHours = i.maxHours; said.push(i.maxHours === null ? '飛多久都可以' : i.maxHours ? `最多飛 ${i.maxHours} 小時` : '不想飛') }
      return said.join('，') || '沒有改'
    },
  }),
  'fact.set': def({
    title: '一個地方要注意的一件事', level: 'write', roles: PC, input: z.object({ place: placeId, key: z.string().max(30), tone: z.enum(['warn', 'good']), text: text(60).min(1) }),
    run(t, i) {
      const what = factName(i.key)
      if (!what) throw new ActionError('invalid', `沒有「${i.key}」這一件`)
      ;(t.facts[i.place] ??= {})[i.key] = { tone: i.tone, text: i.text, ...(what.monthly ? { month: monthOf(t) } : {}) }
      return `${placeOf(i.place).name}，${what.name}：${i.text}`
    },
  }),
  'place.shortlist': def({
    title: '留下候選', level: 'write', roles: PC, whole: () => ['shortlist'], input: z.object({ places: z.array(placeId).max(3) }),
    run(t, i) {
      t.shortlist = [...new Set(i.places)]
      for (const [m, p] of Object.entries(t.votes)) if (!t.shortlist.includes(p)) delete t.votes[m]
      return `候選：${t.shortlist.map((p) => placeOf(p).name).join('、') || '無'}`
    },
  }),
  'place.vote': def({
    title: '投票', level: 'write', roles: PC, input: z.object({ member: z.string(), place: placeId }),
    run(t, i, ctx) {
      const m = find(t.members, i.member, '旅伴')
      if (ctx.actor.role !== 'planner' && ctx.actor.id !== m.id) throw new ActionError('forbidden', '只能投自己的票')
      if (!t.shortlist.includes(i.place)) throw new ActionError('invalid', '只能投候選的地方')
      t.votes[m.id] = i.place
      return `${m.name}投${placeOf(i.place).name}`
    },
  }),
  'place.choose': def({
    title: '決定去哪裡', level: 'write', roles: PC, input: z.object({ place: placeId, reason: text().default('') }),
    run(t, i, ctx) {
      const p = placeOf(i.place)
      t.stops = [{ id: ctx.newId(), place: p.id, name: p.name, nights: Math.max(0, t.days - 1) }]
      const rejected = t.shortlist.filter((x) => x !== p.id).map((x) => placeOf(x).name).join('、')
      const votes = Object.values(t.votes).filter((v) => v === p.id).length
      t.decisions.push({ id: ctx.newId(), station: 'pick', choice: p.name, rejected, reason: i.reason || whyOf(t, p.id), source: votes ? `${votes} 票，資料查於 ${PLACES_CHECKED_AT}` : `資料查於 ${PLACES_CHECKED_AT}`, at: ctx.now(), by: ctx.actor.name })
      suggestGroups(t); reestimate(t); touch(t, 'pick')
      return `去${p.name}`
    },
  }),

  // ── 同行需求 ──
  'member.update': def({
    title: '旅伴的稱呼和需求', level: 'write', roles: PC, input: z.object({ member: z.string(), name: name.optional(), needs: z.array(name).max(12).optional() }),
    run(t, i) {
      const m = find(t.members, i.member, '旅伴')
      if (i.name) m.name = i.name
      if (i.needs) { m.needs = [...new Set(i.needs)]; const left = (m.guessed ?? []).filter((x) => m.needs.includes(x)); if (left.length) m.guessed = left; else delete m.guessed; touch(t, 'needs') }
      return `更新${m.name}`
    },
  }),
  'groups.set': def({
    title: '這趟的狀況', level: 'write', roles: PC, whole: () => ['groups'], input: z.object({ groups: z.array(z.string()).max(20) }),
    run(t, i) {
      const all = templateOf(t.template).groups
      if (i.groups.some((g) => !all.some((x) => x.id === g))) throw new ActionError('invalid', '沒有這個檢查組')
      t.groups = all.map((g) => g.id).filter((g) => i.groups.includes(g))
      // 多了沒做過的檢查，已確認的站要再看一次
      if (t.steps.ready.status === 'done' && blockers(t, 'ready').length) t.steps.ready = { status: 'recheck' }
      return `檢查組：${all.filter((g) => t.groups.includes(g.id)).map((g) => g.name).join('、') || '無'}`
    },
  }),

  // ── 日期與路線 ──
  'trip.setStart': def({ title: '出發日', level: 'write', roles: PC, input: z.object({ start: date }), run(t, i) { t.start = i.start; reestimate(t); touch(t, 'route'); return i.start ? `${i.start} 出發` : '日期未定' } }),
  'stops.set': def({
    title: '住哪裡、各幾晚', level: 'write', roles: PC, whole: () => ['stops', 'days'],
    input: z.object({ stops: z.array(z.object({ id: z.string().optional(), place: stopPlace, name, nights: z.number().int().min(0).max(60), /** 緯度、經度，地圖連線用 */ at: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).optional() })).min(1).max(20) }),
    run(t, i, ctx) {
      t.stops = i.stops.map((s) => ({ ...s, id: s.id ?? ctx.newId() }))
      t.days = t.stops.reduce((n, s) => n + s.nights, 0) + 1
      suggestGroups(t); reestimate(t); touch(t, 'route')
      return t.stops.map((s) => `${s.name} ${s.nights} 晚`).join('、')
    },
  }),
  'stops.add': def({
    title: '路線多一站', level: 'write', roles: PC, whole: () => ['stops', 'days'], input: z.object({ place: stopPlace, name: name.optional() }),
    run(t, i, ctx) {
      const s = { id: ctx.newId(), place: i.place, name: i.name ?? placeOf(i.place).name, nights: 1 }, whole = t.stops.find((x) => x.place === s.place && (isWholeCountry(x) || x.name === landOf(s.name)))
      if (t.stops.length >= 20) throw new ActionError('invalid', '最多 20 站')
      // 原本只寫國家，現在知道是哪個城市，就換掉，不多一站
      if (whole && !isWholeCountry(s)) { const was = whole.name; whole.name = s.name; delete whole.at; touch(t, 'route'); return `${was}去${s.name}` }
      // 天數先不變，從住最久的那一站分幾晚出來
      const long = [...t.stops].sort((a, b) => b.nights - a.nights)[0]
      if (long && long.nights > 1) { s.nights = Math.floor(long.nights / 2); long.nights -= s.nights }
      const last = t.stops.findLastIndex((x) => x.place === s.place)
      t.stops.splice(last < 0 ? t.stops.length : last + 1, 0, s)
      t.days = t.stops.reduce((n, x) => n + x.nights, 0) + 1
      suggestGroups(t); reestimate(t); touch(t, 'route')
      return `多一站：${s.name} ${s.nights} 晚`
    },
  }),
  'cap.set': def({ title: '預算上限', level: 'write', roles: PC, input: z.object({ cap: money.nullable() }), run(t, i) { t.cap = i.cap; return i.cap === null ? '不設上限' : `上限 ${i.cap.toLocaleString('en-US')} 元` } }),

  // ── 交通與住宿 ──
  'cost.set': def({
    title: '記下金額', level: 'write', roles: PC,
    input: z.object({ key: costKey, low: money, high: money.optional(), status: z.enum(['checked', 'booked', 'actual']), source: text(500).default('') }),
    run(t, i, ctx) {
      const high = i.high ?? i.low
      if (high < i.low) throw new ActionError('invalid', '最高金額不能比最低少')
      t.costs[i.key] = { range: [i.low, high], status: i.status, basis: '', source: i.source, checkedAt: ctx.now().slice(0, 10) }
      if (i.status !== 'actual' && t.steps.ready.status === 'done') t.steps.ready = { status: 'recheck' }
      return `${COST_NAME[i.key]}${STATUS_NAME[i.status]} ${i.low.toLocaleString('en-US')}${high > i.low ? `–${high.toLocaleString('en-US')}` : ''} 元`
    },
  }),
  'cost.kid': def({
    title: '小孩怎麼算', level: 'write', roles: PC, input: z.object({ key: costKey, share: z.number().min(0).max(1).nullable() }),
    run(t, i) { if (i.share === null) delete t.kidShare[i.key]; else t.kidShare[i.key] = i.share; reestimate(t); return `小孩的${COST_NAME[i.key]}${i.share === null ? '回到預設' : i.share === 0 ? '不算' : i.share === 1 ? '和大人一樣' : `算大人的 ${Math.round(i.share * 100)}%`}` },
  }),
  'entry.set': def({
    title: '記下一國的入境規定', level: 'write', roles: PC,
    input: z.object({ place: placeId, visa: text(60).min(1), stay: text(60).default(''), passport: text(60).default(''), todo: text(120).default('') }),
    run(t, { place, ...i }, ctx) {
      const k = entryKey(place)
      if (k === 'taiwan') throw new ActionError('invalid', '台灣不用入境')
      t.entry[k] = { ...i, checkedAt: ctx.now().slice(0, 10) }
      return `${placeOf(k).name}入境：${i.visa}${i.stay && `，${i.stay}`}`
    },
  }),
  'trip.setPassport': def({
    title: '拿哪一國的護照', level: 'write', roles: PC, input: z.object({ passport: text(30).min(1) }),
    run(t, i) { if (i.passport !== t.passport) { t.passport = i.passport; t.entry = {}; t.drafts = t.drafts.filter((d) => !d.field.startsWith('entry:')); touch(t, 'needs') } return `${i.passport}護照` },
  }),
  'offer.add': def({
    title: '記下一個交通或住宿選項', level: 'write', roles: PC,
    input: z.object({ slot: z.string().max(60), title: name, price: money.nullable().default(null), mins: z.number().int().min(0).max(6000).nullable().default(null), refund: z.enum(['free', 'no', '']).default(''), until: date.default(''), note: text(120).default(''), url: z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(500)]).default(''), pick: z.boolean().default(false), ride: z.enum(LEG_RIDES.map(([x]) => x) as [Ride, ...Ride[]]).optional(), best: z.literal(true).optional(), why: text(80).optional(), no: text(60).optional(), sim: z.literal(true).optional() }),
    run(t, { pick, ...i }, ctx) {
      const s = slotsOf(t).find((x) => x.id === i.slot)
      if (!s) throw new ActionError('invalid', '路線裡沒有這一段')
      if (pick) unpick(t, s.id)
      if (t.offers.filter((o) => o.slot === s.id).length >= 12) throw new ActionError('invalid', '這一段最多比 12 個')
      const old = t.offers.findIndex((o) => o.slot === s.id && o.state === 'idea' && o.title === i.title)
      if (old >= 0) t.offers.splice(old, 1)
      t.offers.push({ id: ctx.newId(), ...i, title: noCodes(i.title), note: noCodes(i.note), state: pick ? 'picked' : 'idea', from: s.from, to: s.to, checkedAt: ctx.now().slice(0, 10), by: ctx.actor.name })
      if (pick) recost(t, s.kind)
      return `${s.name}：${pick ? '選' : '多一個選項，'}${noCodes(i.title)}${i.price === null ? '' : ` ${i.price.toLocaleString('en-US')} 元`}`
    },
  }),
  'offer.pick': def({
    title: '選這個交通或住宿', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i, ctx) {
      const o = find(t.offers, i.id, '選項'), s = slotOf(t, o.slot)
      if (o.from !== s.from || o.to !== s.to) throw new ActionError('stale', '日期改過，這個要重查')
      unpick(t, s.id); o.state = 'picked'; recost(t, s.kind)
      const rest = t.offers.filter((x) => x.slot === s.id && x !== o).map((x) => x.title).join('、').slice(0, 200)
      if (rest) t.decisions.push({ id: ctx.newId(), station: 'book', choice: o.title, rejected: rest, reason: o.note, source: o.url, at: ctx.now(), by: ctx.actor.name })
      return `${s.name}：選${o.title}`
    },
  }),
  'offer.takeAll': def({
    title: '還沒選的交通住宿都照推薦', level: 'human', roles: PC, input: none,
    run(t, _i, ctx) {
      if (t.settled && ctx.actor.role !== 'planner') throw new ActionError('forbidden', '已經定案，想改就提議')
      const list = suggested(t)
      if (!list.length) throw new ActionError('invalid', '沒有可以照推薦的')
      for (const x of list) { const { a, input } = resolve(x.call, ctx); a.run(t, input, ctx) }
      return `交通住宿照推薦選了 ${list.length} 段`
    },
  }),
  'offer.book': def({
    title: '訂好了，記下來', level: 'write', roles: PC,
    input: z.object({ id: z.string(), price: money, refund: z.enum(['free', 'no', '']).default(''), until: date.default('') }),
    run(t, i, ctx) {
      const o = find(t.offers, i.id, '選項'), s = slotOf(t, o.slot), was = chosenOf(t, s.id)
      if (was && was !== o) { if (was.state === 'booked') throw new ActionError('blocked', '這一段已經訂好了，先拿掉再換'); was.state = 'idea' }
      Object.assign(o, { state: 'booked', price: i.price, refund: i.refund, until: i.refund === 'free' ? i.until : '', from: s.from, to: s.to, checkedAt: ctx.now().slice(0, 10) })
      // 人自己填的金額，就不是示範了
      delete o.sim
      t.deadlines = t.deadlines.filter((d) => d.id !== `d-${o.id}`)
      if (o.until) { t.deadlines.push({ id: `d-${o.id}`, title: `${s.name.slice(0, 30)}免費取消`, date: o.until, ifMissed: '要付取消費' }); t.deadlines.sort((a, b) => a.date.localeCompare(b.date)) }
      recost(t, s.kind)
      if (t.steps.ready.status === 'done') t.steps.ready = { status: 'recheck' }
      return `訂好了：${s.name}，${o.title} ${i.price.toLocaleString('en-US')} 元`
    },
  }),
  'offer.drop': def({
    title: '拿掉一個交通或住宿', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) {
      const o = find(t.offers, i.id, '選項'), s = slotsOf(t).find((x) => x.id === o.slot)
      t.offers = t.offers.filter((x) => x !== o); t.deadlines = t.deadlines.filter((d) => d.id !== `d-${o.id}`)
      if (o.state !== 'idea') { if (s) recost(t, s.kind); else reestimate(t) }
      return `拿掉：${o.title}`
    },
  }),
  // ── 每一餐 ──
  'eat.advice': def({
    title: '每一餐推薦哪一家、為什麼', level: 'read', roles: ALL, input: none,
    run: (t) => mealsOf(t).map((m) => { const b = mealBoard(t, m, t.eats.filter((e) => e.item === m.item.id).map((e) => wantedIn(t, e))); return { item: m.item.id, day: m.n + 1, time: m.item.time, meal: m.name, picked: pickedOf(t, m.item.id)?.title ?? null, best: pickOf(b)?.name ?? null, unknown: b.unknown, options: b.options.map((o) => ({ name: o.name, why: o.why, no: o.no })) } }),
  }),
  'eat.add': def({
    title: '記下一餐的一個選項', level: 'write', roles: PC,
    input: z.object({
      item: z.string().max(60), title: text(40).min(1), kind: z.enum(['sit', 'snack', 'store', 'hotel']).default('sit'),
      price: z.tuple([money, money]).refine(([a, b]) => a <= b).nullable().default(null), walk: z.number().int().min(0).max(300).nullable().default(null),
      hours: z.array(z.tuple([time, time])).min(1).max(4).nullable().default(null), closed: z.array(z.number().int().min(0).max(6)).max(7).nullable().default(null), reserve: z.enum(['need', 'no', '']).default(''),
      veg: yesNo, kid: yesNo, elder: yesNo, avoid: z.record(z.string().trim().min(1).max(20), z.enum(['yes', 'no'])).default({}).refine((x) => Object.keys(x).length <= 20),
      at: spotFacts.at, note: text(120).default(''), url: z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(500)]).default(''), pick: z.boolean().default(false), sure: z.boolean().default(false), sim: z.literal(true).optional(),
    }),
    run(t, { pick, sure, ...i }, ctx) {
      const m = mealAt(t, i.item)
      if (!m) throw new ActionError('invalid', '這一餐已經不在，或已經訂好了')
      const same = t.eats.find((e) => e.item === i.item && e.title === i.title)
      // 選好的那家再交一次：沒說要換就不動它
      if (same?.state === 'picked') { if (!pick) return `${i.title}已經選好了`; if (releaseEat(t, same)) clearItemChecks(t, i.item) }
      t.eats = t.eats.filter((e) => e !== same)
      if (t.eats.filter((e) => e.item === i.item).length >= 12) throw new ActionError('invalid', '這一餐最多比 12 個')
      t.eats.push({ id: ctx.newId(), ...i, state: 'idea', checkedAt: ctx.now().slice(0, 10), by: ctx.actor.name })
      if (pick) pickEat(t, t.eats.at(-1)!.id, sure, ctx)
      return `第 ${m.n + 1} 天${m.name}：${pick ? '吃' : '多一個選項，'}${i.title}`
    },
  }),
  'eat.pick': def({
    title: '這一餐吃這家', level: 'write', roles: PC, input: z.object({ id: z.string(), /** 不合這趟的人或沒開，看過還是要選 */ sure: z.boolean().default(false) }),
    run(t, i, ctx) { const { m, o } = pickEat(t, i.id, i.sure, ctx); return `第 ${m.n + 1} 天${m.name}：吃${o.title}` },
  }),
  'eat.drop': def({
    title: '拿掉一餐的一個選項', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) { const o = find(t.eats, i.id, '選項'); if (o.state === 'picked' && releaseEat(t, o)) clearItemChecks(t, o.item); t.eats = t.eats.filter((x) => x !== o); return `拿掉：${o.title}` },
  }),
  // ── 全部看過，推薦一個 ──
  'ride.look': def({
    title: '每一站當地怎麼移動，照手上的資料先推薦一個', level: 'read', roles: ALL, input: none,
    run: (t) => ({ boards: t.stops.map((s) => rideBoard(t, s)), /** 有人能開車就會改成租車的地方 */ drive: driveAsk(t) }),
  }),
  'best.set': def({
    title: '全部看過，推薦一個', level: 'write', roles: PC, input: z.object({ boards: z.array(board).min(1).max(60) }),
    run(t, i, ctx) {
      const said: string[] = []
      for (const b of i.boards) {
        const k = kindOf(b.topic), x = topicAt(t, b.topic)
        if (!k || !x) throw new ActionError('invalid', `這趟沒有「${b.topic}」`)
        const bad = boardError(b, k.all)
        if (bad) throw new ActionError('invalid', `${x.title}：${bad}`)
        const was = t.best[x.id]
        if (was && was.pick !== b.pick && k.touch) touch(t, k.touch)
        t.best[x.id] = { ...b, mark: x.mark, by: ctx.actor.name, at: ctx.now() }
        said.push(`${x.title}：${pickOf(b)?.name ?? '沒有適合的'}`)
      }
      // 路線拿掉的那幾題一起清掉
      for (const id of Object.keys(t.best)) if (!topicAt(t, id)) delete t.best[id]
      return said.join('、')
    },
  }),
  'best.pick': def({
    title: '換成另一個選項', level: 'write', roles: PC, input: z.object({ topic: z.string().max(80), id: z.string().max(60), /** 寫了不行，人看過還是要選 */ sure: z.boolean().default(false) }),
    run(t, i) {
      const b = Object.hasOwn(t.best, i.topic) ? t.best[i.topic] : undefined, x = topicAt(t, i.topic), k = kindOf(i.topic)
      if (!b || !x || !k) throw new ActionError('invalid', '還沒有這個推薦')
      const o = find(b.options, i.id, '選項')
      if (o.no && !i.sure) throw new ActionError('blocked', `${o.name}不行：${o.no}`)
      if (b.pick !== o.id) { b.pick = o.id; b.mine = true; if (k.touch) touch(t, k.touch) }
      return `${x.title}改成${o.name}`
    },
  }),
  // ── 省錢 ──
  'saving.list': def({ title: '怎麼省錢：全部看過，推薦一個', level: 'read', roles: PC, input: none, run: (t, _i, ctx) => savingView(t, ctx.now().slice(0, 10)) }),
  'saving.adopt': def({
    title: '照這個方法省', level: 'human', roles: PC, input: z.object({ id: z.string().max(80) }),
    run(t, i, ctx) {
      if (t.settled && ctx.actor.role !== 'planner') throw new ActionError('forbidden', '已經定案，想改就提議')
      const list = savings(t, ctx.now().slice(0, 10)), x = list.find((s) => s.id === i.id)
      if (!x) throw new ActionError('stale', '行程剛改過，再看一次怎麼省')
      if (x.no) throw new ActionError('blocked', x.no)
      for (const c of x.calls) { const { a, input } = resolve(c, ctx); a.run(t, input, ctx) }
      t.saved = [...t.saved.filter((s) => s.ref !== x.ref && !(s.way === 'date' && x.way === 'date')), { way: x.way, name: x.name, save: x.save ?? null, ref: x.ref, start: t.start, at: ctx.now(), by: ctx.actor.name, ...(x.sim ? { sim: true as const } : {}) }]
      // 換住宿時，選住宿的功能已經記過原因
      if (x.calls[0]?.name !== 'offer.pick') t.decisions.push({ id: ctx.newId(), station: x.way === 'date' ? 'pick' : 'book', choice: x.name, rejected: list.filter((s) => s !== x && !s.no).map((s) => s.name).join('、').slice(0, 200), reason: x.plus.join('，').slice(0, 200), source: x.marks.find((m) => m.src)?.src?.url ?? '', at: ctx.now(), by: ctx.actor.name })
      return `省錢：${x.name}`
    },
  }),
  'deadline.add': def({
    title: '加一個期限', level: 'write', roles: PC, input: z.object({ title: name, date: z.iso.date(), ifMissed: text().default('') }),
    run(t, i, ctx) { t.deadlines.push({ id: ctx.newId(), ...i }); t.deadlines.sort((a, b) => a.date.localeCompare(b.date)); return `期限：${i.title}` },
  }),
  'deadline.remove': def({ title: '拿掉期限', level: 'write', roles: PC, input: z.object({ id: z.string() }), run(t, i) { const d = find(t.deadlines, i.id, '期限'); t.deadlines = t.deadlines.filter((x) => x !== d); return `拿掉期限：${d.title}` } }),

  // ── 景點取捨 ──
  'spot.add': def({
    title: '加景點或餐廳', level: 'write', roles: PC,
    input: z.object({ name, type: z.enum(['sight', 'food']).default('sight'), kind: z.enum(['must', 'maybe']).default('maybe'), rain: z.boolean().default(false), note: text().default(''), ...spotFacts }),
    run(t, i, ctx) { t.spots.push({ id: ctx.newId(), ...i }); touch(t, 'sights'); return `加入${i.name}` },
  }),
  'spot.update': def({
    title: '改景點或餐廳', level: 'write', roles: PC,
    input: z.object({ id: z.string(), kind: z.enum(['must', 'maybe']).optional(), rain: z.boolean().optional(), note: text().optional(), ...spotFacts }),
    run(t, { id, ...i }) { const s = find(t.spots, id, '景點'); Object.assign(s, i); touch(t, 'sights'); return `更新${s.name}` },
  }),
  'spot.remove': def({ title: '拿掉景點或餐廳', level: 'write', roles: PC, input: z.object({ id: z.string() }), run(t, i) { const s = find(t.spots, i.id, '景點'); t.spots = t.spots.filter((x) => x !== s); touch(t, 'sights'); return `拿掉${s.name}` } }),

  // ── 每日行程 ──
  'plan.scaffold': def({
    title: '先排一版', level: 'write', roles: PC, input: none,
    run(t, _i, ctx) {
      const missing = t.days - t.plan.length
      if (missing <= 0) throw new ActionError('invalid', '每一天都有了')
      t.plan = scaffold(t, ctx.newId)
      touch(t, 'daily')
      return `排出 ${missing} 天的初版`
    },
  }),
  'plan.review': def({ title: '行程順不順、怎麼改', level: 'read', roles: PC, input: none, run: (t) => ({ list: review(t), gaps: reviewGaps(t) }) }),
  'plan.fix': def({
    title: '照建議把行程改順', level: 'write', roles: PC, whole: () => ['plan'], input: z.object({ ids: z.array(z.string().max(80)).min(1).max(40) }),
    run(t, i, ctx) {
      const said: string[] = [], before = new Set(review(t).map((f) => f.id))
      const fix = (id: string) => { const f = review(t).find((x) => x.id === id); if (!f?.fix) return; for (const c of f.fix.calls) { const { a, input } = resolve(c, ctx); a.run(t, input, ctx) } said.push(f.fix.label) }
      // 改了一件，後面的建議可能變了，所以每次重新看
      i.ids.forEach(fix)
      // 搬過去之後才少了午餐或午睡，一起補上；人本來就看到、沒選的不動
      if (said.length) for (const f of review(t)) if (!before.has(f.id) && (f.kind === 'meal' || f.kind === 'rest')) fix(f.id)
      if (!said.length) throw new ActionError('stale', '行程已經改過，再看一次')
      return said.join('、')
    },
  }),
  'plan.fill': def({
    title: '一次排好每一天', level: 'write', roles: PC, whole: () => ['plan', 'days', 'stops', 'start'],
    input: z.object({ days: z.array(z.object({ kind: dayKind, title: name, note: text().default(''), items: z.array(z.object(itemFields).partial({ why: true, cost: true, prep: true, onDay: true, backup: true }).omit({ fixed: true })).max(40) })).min(1).max(60) }),
    run(t, i, ctx) {
      if (i.days.length !== t.days) throw new ActionError('invalid', `這趟是 ${t.days} 天，排了 ${i.days.length} 天`)
      if (t.plan.some((d) => d.items.some((x) => x.fixed))) throw new ActionError('blocked', '有已經訂好的事，不能整份換掉')
      for (const d of t.plan) for (const x of d.items) clearItemChecks(t, x.id)
      t.plan = i.days.map((d) => ({ id: ctx.newId(), kind: d.kind, title: d.title, note: d.note, cost: {}, items: d.items.map((x) => ({ id: ctx.newId(), why: '', cost: {}, prep: [], onDay: [], backup: '', fixed: false, ...x })).sort(byTime) }))
      touch(t, 'daily')
      return `排好 ${t.days} 天`
    },
  }),
  'day.add': def({
    title: '加一天', level: 'write', roles: PC, input: z.object({ kind: dayKind, title: name, note: text().default(''), cost: costs.default({}) }),
    run(t, i, ctx) { if (t.plan.length >= 60) throw new ActionError('invalid', '最多 60 天'); t.plan.push({ id: ctx.newId(), ...i, items: [] }); touch(t, 'daily'); return `第 ${t.plan.length} 天：${i.title}` },
  }),
  'day.update': def({
    title: '改這一天', level: 'write', roles: PC, input: z.object({ id: z.string(), kind: dayKind.optional(), title: name.optional(), note: text().optional(), cost: costs.optional() }),
    run(t, { id, ...i }) { const d = dayAt(t, id); Object.assign(d, i); touch(t, 'daily'); return `更新：${d.title}` },
  }),
  'day.swap': def({
    title: '兩天對調', level: 'write', roles: PC, input: z.object({ a: z.string(), b: z.string() }),
    run(t, i) {
      const a = t.plan.indexOf(dayAt(t, i.a)), b = t.plan.indexOf(dayAt(t, i.b))
      ;[t.plan[a], t.plan[b]] = [t.plan[b]!, t.plan[a]!]
      touch(t, 'daily')
      return `第 ${a + 1} 天和第 ${b + 1} 天對調`
    },
  }),
  'day.remove': def({
    title: '拿掉這一天', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) { const d = dayAt(t, i.id); d.items.forEach((x) => clearItemChecks(t, x.id)); t.plan = t.plan.filter((x) => x !== d); touch(t, 'daily'); return `拿掉：${d.title}` },
  }),
  'item.add': def({
    title: '加一件事', level: 'write', roles: PC,
    input: z.object({ day: z.string(), ...itemFields }).partial({ why: true, cost: true, prep: true, onDay: true, backup: true, fixed: true }),
    run(t, { day, ...i }, ctx) {
      const d = dayAt(t, day)
      if (d.items.length >= 40) throw new ActionError('invalid', '一天最多 40 件事')
      d.items.push({ id: ctx.newId(), why: '', cost: {}, prep: [], onDay: [], backup: '', fixed: false, ...i })
      d.items.sort(byTime); touch(t, 'daily')
      return `${i.time} ${i.title}`
    },
  }),
  'item.update': def({
    title: '改一件事', level: 'write', roles: PC, input: z.object(itemFields).partial().extend({ id: z.string() }),
    run(t, { id, ...i }) {
      const { day, item } = itemAt(t, id)
      if (i.prep && i.prep.join('\n') !== item.prep.join('\n')) clearItemChecks(t, id)
      Object.assign(item, i); day.items.sort(byTime); touch(t, 'daily')
      return `更新：${item.title}`
    },
  }),
  'item.move': def({
    title: '搬到另一天', level: 'write', roles: PC, input: z.object({ id: z.string(), day: z.string() }),
    run(t, i) {
      const { day, item } = itemAt(t, i.id), to = dayAt(t, i.day)
      if (to.items.length >= 40) throw new ActionError('invalid', '一天最多 40 件事')
      day.items = day.items.filter((x) => x !== item); to.items.push(item); to.items.sort(byTime); if (day !== to) { untitle(day, item.title); if (/還沒有景點$|^(?:附近走走|休息半天|自由活動)$/.test(to.title) && !isVague(item.title) && !isMeal(item.title) && !isLogi(item.title)) to.title = item.title } touch(t, 'daily')
      return `${item.title}搬到第 ${t.plan.indexOf(to) + 1} 天`
    },
  }),
  'item.useBackup': def({
    title: '換成備案', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) {
      const { item } = itemAt(t, i.id)
      if (item.fixed) throw new ActionError('blocked', '這件事已訂，先解除鎖定')
      if (!item.backup) throw new ActionError('invalid', '這件事沒有備案')
      // 對調，原本的安排留作備案
      const old = item.title
      item.title = item.backup.slice(0, 60); item.backup = old; item.prep = []; clearItemChecks(t, item.id)
      // 旅途中臨時換備案，不用把出門前的站再確認一次
      if (t.steps.ready.status !== 'done') touch(t, 'daily')
      return `${old}改用備案`
    },
  }),
  'day.adapt': def({
    title: '臨時改這一天', level: 'write', roles: PC, whole: () => ['plan'],
    input: z.object({
      day: z.string(), label: name,
      edits: z.array(z.object({ id: z.string(), title: name.optional(), time: time.optional(), day: z.string().optional(), skip: z.literal(true).optional() })).max(40).default([]),
      add: z.array(z.object({ time, title: name })).max(5).default([]),
    }).refine((i) => i.edits.length + i.add.length > 0),
    run(t, i, ctx) {
      const today = dayAt(t, i.day)
      for (const e of i.edits) {
        const { day: d, item } = itemAt(t, e.id)
        if (item.fixed) throw new ActionError('blocked', `「${item.title}」已經訂好，不能臨時改`)
        if (t.progress[item.id]) throw new ActionError('stale', `「${item.title}」已經做完或跳過了，再看一次`)
        if (e.time) item.time = e.time
        if (e.title && e.title !== item.title) {
          // 換成別的：花費和要帶的是原本那個的，不留著誤導；原本的當備案
          if (d.title === item.title) d.title = e.title
          Object.assign(item, { backup: item.title, title: e.title, why: '', cost: {}, prep: [], onDay: [] }); clearItemChecks(t, item.id)
        }
        if (e.skip) t.progress[item.id] = { by: ctx.actor.name, at: ctx.now(), skip: true }
        if (e.day && e.day !== d.id) {
          const to = dayAt(t, e.day), gone = d.title === item.title
          d.items = d.items.filter((x) => x !== item); to.items.push(item)
          // 那天的名字就是這件事的話，等對調的那件搬進來再換
          if (gone) d.title = i.edits.map((x) => x.day === d.id && itemAt(t, x.id).item.title).find(Boolean) || '自由安排'
        }
      }
      for (const a of i.add) today.items.push({ id: ctx.newId(), ...a, why: '', cost: {}, prep: [], onDay: [], backup: '', fixed: false })
      if (t.plan.some((d) => d.items.length > 40)) throw new ActionError('invalid', '一天最多 40 件事')
      for (const d of t.plan) d.items.sort(byTime)
      // 旅途中臨時改，不用把出門前的站再確認一次
      if (t.steps.ready.status !== 'done') touch(t, 'daily')
      return `第 ${t.plan.indexOf(today) + 1} 天：${i.label}`
    },
  }),
  'item.remove': def({
    title: '拿掉一件事', level: 'write', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) { const { day, item } = itemAt(t, i.id); clearItemChecks(t, item.id); day.items = day.items.filter((x) => x !== item); untitle(day, item.title); touch(t, 'daily'); return `拿掉：${item.title}` },
  }),

  // ── 確認、決定、提案 ──
  'check.set': def({
    title: '打勾', always: true, level: 'write', roles: PC, input: z.object({ id: z.string(), done: z.boolean() }),
    run(t, i, ctx) {
      const all = [...STATIONS.flatMap((s) => checksFor(t, s).map((c) => ({ ...c, s }))), ...prepChecks(t).map((c) => ({ ...c, s: 'ready' as StationId }))]
      const c = all.find((x) => x.id === i.id)
      if (!c) throw new ActionError('invalid', '找不到這個檢查項目')
      if (i.done) t.checks[i.id] = { by: ctx.actor.name, at: ctx.now() }
      else { delete t.checks[i.id]; if (t.steps.ready.status === 'done' && isMust(c)) t.steps.ready = { status: 'recheck' } }
      return `${i.done ? '完成' : '取消'}：${c.text}`
    },
  }),
  'station.confirm': def({
    title: '這一步好了', level: 'write', roles: PC, input: z.object({ station }),
    run(t, i, ctx) {
      const why = blockers(t, i.station)
      if (why.length) throw new ActionError('blocked', why.join('、'))
      t.steps[i.station] = { status: 'done', by: ctx.actor.name, at: ctx.now() }
      return `確認：${stationName(t, i.station)}`
    },
  }),
  'station.skip': def({
    title: '先略過，之後再確認', level: 'write', roles: PC, input: z.object({ station }),
    run(t, i, ctx) {
      if (i.station === 'ready') throw new ActionError('blocked', '出門前確認不能略過')
      if (i.station === 'pick' && !t.stops.length) throw new ActionError('blocked', '先選一個地方')
      t.steps[i.station] = { status: 'skipped', by: ctx.actor.name, at: ctx.now() }
      return `略過：${stationName(t, i.station)}`
    },
  }),
  'decision.add': def({
    title: '記一個決定', level: 'write', roles: PC, input: z.object({ station, choice: name, rejected: text().default(''), reason: text().default(''), source: text(500).default('') }),
    run(t, i, ctx) { t.decisions.push({ id: ctx.newId(), ...i, at: ctx.now(), by: ctx.actor.name }); return `決定：${i.choice}` },
  }),
  'proposal.add': def({
    title: '提議', always: true, level: 'write', roles: PC, input: z.object({ text: text(300).min(1), on: z.string().max(60).optional() }),
    run(t, i, ctx) {
      const what = i.on && topicOf(t, i.on)
      if (i.on && !what) throw new ActionError('invalid', '這一項已經不在了')
      if (t.proposals.length >= 200) throw new ActionError('invalid', '討論太多了，先整理一下')
      t.proposals.push({ id: ctx.newId(), by: ctx.actor.name, text: i.text, at: ctx.now(), status: 'open', ...(i.on ? { on: i.on } : {}), votes: {}, says: [] })
      return `提議${what ? `（${what}）` : ''}：${i.text}`
    },
  }),
  'proposal.vote': def({
    title: '贊成或反對提議', always: true, level: 'write', roles: PC, input: z.object({ id: z.string(), ok: z.boolean().nullable() }),
    run(t, i, ctx) {
      const p = find(t.proposals, i.id, '提議'), me = whoami(t, ctx)
      p.votes ??= {}
      if (i.ok === null) delete p.votes[me.id]; else p.votes[me.id] = i.ok
      return `${me.name}${i.ok === null ? '收回意見' : i.ok ? '贊成' : '反對'}：${p.text}`
    },
  }),
  'proposal.say': def({
    title: '接著討論', always: true, level: 'write', roles: PC, input: z.object({ id: z.string(), text: text(300).min(1) }),
    run(t, i, ctx) {
      const p = find(t.proposals, i.id, '提議')
      p.says ??= []
      if (p.says.length >= 100) throw new ActionError('invalid', '這則討論太長了，開一個新的')
      p.says.push({ by: ctx.actor.name, text: i.text, at: ctx.now() })
      return `${p.text.slice(0, 20)}：${i.text}`
    },
  }),
  'proposal.answer': def({
    title: '回覆提議', level: 'write', roles: PC, input: z.object({ id: z.string(), accept: z.boolean() }),
    run(t, i) { const p = find(t.proposals, i.id, '提議'); p.status = i.accept ? 'accepted' : 'declined'; return `${i.accept ? '採用' : '不採用'}：${p.text}` },
  }),
  // ── AI 填的草稿 ──
  'spec.read': def({ title: '每一格要填什麼、現在填了沒', level: 'read', roles: PC, input: z.object({ missing: z.boolean().default(false) }), run: (t, i) => specOf(t, i.missing) }),
  'trip.read': def({
    title: '整趟行程的內容', level: 'read', roles: PC, input: none,
    run: ({ log: _l, invited: _i, replies: _r, votes: _v, ranges: _g, ...t }) => structuredClone(t),
  }),
  'draft.submit': def({
    title: '填好草稿，等人決定', level: 'draft', roles: PC,
    input: z.object({
      drafts: z.array(z.object({
        field: z.string().max(60), title: name, why: text(300).default(''),
        options: z.array(z.object({ label: name, note: text(200).default(''), calls: z.array(callIn).min(1).max(5), sources: z.array(source).max(5).default([]) })).max(30),
      })).min(1).max(MAX_DRAFTS),
    }),
    run(t, i, ctx) {
      const fields = fieldsOf(t)
      for (const d of i.drafts) {
        const f = fields.find((x) => x.id === d.field), bad = (m: string) => { throw new ActionError('invalid', `「${d.title}」：${m}`) }
        if (!f) return bad(`沒有「${d.field}」這一格`)
        for (const o of d.options) {
          // 畫面一列只看得到一個，不能夾帶
          if (isSortField(f.id) && o.calls.length > 1) bad('一個選項只放一個願望')
          if (f.source && ctx.via === 'ai' && !o.sources.length) bad(`${o.label}沒有附來源`)
          if (o.sources.some((s) => s.checkedAt > ctx.now().slice(0, 10))) bad('查詢日期在未來')
          for (const c of o.calls) if (!f.actions.includes(c.name) || (f.fits && !f.fits(c as Call))) bad(`這一格不能用 ${c.name} 這樣填`)
          // 先試算一次，填不進去的現在就說
          try { batch(t, o.calls as Call[], { ...ctx, via: 'ai', newId: trial() }) } catch (e) { bad(e instanceof ActionError ? e.message : '內容不對') }
        }
        // 同一格只留最新的一份
        t.drafts = t.drafts.filter((x) => x.field !== d.field)
        t.drafts.push({ id: ctx.newId(), ...d, options: d.options as Draft['options'], by: ctx.actor.name, at: ctx.now(), seen: t.log.at(-1)?.id ?? '', ...(ctx.via === 'ai' ? {} : { sim: true as const }) })
      }
      const ready = i.drafts.filter((d) => d.options.length).length
      return `AI 填好 ${ready} 項，等你決定${i.drafts.length > ready ? `；${i.drafts.length - ready} 項查不到` : ''}`
    },
  }),
  'draft.accept': def({
    title: '採用 AI 填的', level: 'human', roles: PC,
    input: z.object({ picks: z.array(z.object({ id: z.string(), options: z.array(z.number().int().min(0).max(29)).min(1).max(30), /** 人改過的重要程度：第幾個 → 哪一種 */ levels: z.record(z.string().regex(/^\d{1,2}$/), level).optional() })).min(1).max(MAX_DRAFTS), /** 後來有人改過同一處，看過了還是要用 */ sure: z.boolean().default(false) }),
    run(t, i, ctx) {
      if (t.settled && ctx.actor.role !== 'planner') throw new ActionError('forbidden', '已經定案，想改就提議')
      const fields = fieldsOf(t), order = (id: string) => fields.findIndex((f) => f.id === find(t.drafts, id, '草稿').field)
      const done: string[] = []
      for (const p of [...i.picks].sort((a, b) => order(a.id) - order(b.id))) {
        const d = find(t.drafts, p.id, '草稿'), f = fields.find((x) => x.id === d.field)
        if (!f) throw new ActionError('invalid', `「${d.title}」現在用不到了`)
        if (!i.sure && draftMoved(t, d)) throw new ActionError('stale', `「${d.title}」填好之後又改過，看一下再採用`)
        const picked = [...new Set(p.options)].map((n) => d.options[n]).filter((o) => !!o)
        if (!picked.length || (f.pick === 'one' && picked.length > 1)) throw new ActionError('invalid', '選一個')
        // 交通住宿和每一餐，沒選的也留著比，之後想換不用重查
        const offer = d.field.startsWith('offer:'), meal = d.field.startsWith('meal:')
        const keep = offer || meal ? d.options.filter((o) => !picked.includes(o)) : []
        for (const o of [...keep, ...picked]) for (const call of o.calls) {
          const c = offer || meal ? { ...call, input: { ...(call.input as object), pick: picked.includes(o), url: (call.input as { url?: string }).url || (o.sources[0]?.url ?? ''), ...(d.sim && offer ? { sim: true } : {}), ...(meal ? { sure: i.sure } : {}) } } : leveled(call, p.levels?.[d.options.indexOf(o)])
          const { a, input } = resolve(c, { ...ctx, via: 'ai' })
          if (!f.actions.includes(c.name) || a.level !== 'write') throw new ActionError('invalid', '這一格不能這樣填')
          a.run(t, input, ctx)
          if (meal && o.sources[0]) { const x = input as { item: string; title: string }, e = t.eats.find((y) => y.item === x.item && y.title === x.title); if (e) e.checkedAt = o.sources[0].checkedAt }
          if (c.name === 'fact.set' && o.sources[0]) { const x = input as { place: string; key: string }; t.facts[x.place]![x.key]!.src = o.sources[0] }
        }
        sortedOff(t, d.field)
        const src = picked.flatMap((o) => o.sources)
        if (src.length) { t.sources[d.field] = [...(f.pick === 'many' ? t.sources[d.field] ?? [] : []), ...src].slice(-30); if (d.field.startsWith('entry:')) { const e = t.entry[d.field.slice(6)]; if (e) e.checkedAt = src.map((s) => s.checkedAt).sort()[0]! } }
        // 有得選的，把選了什麼、沒選什麼記下來；每一餐的選項本來就留著，不用再記一份
        if (f.pick === 'one' && d.options.length > 1 && !meal) t.decisions.push({ id: ctx.newId(), station: f.station, choice: picked[0]!.label, rejected: d.options.filter((o) => o !== picked[0]).map((o) => o.label).join('、').slice(0, 200), reason: picked[0]!.note || d.why.slice(0, 200), source: src[0]?.url ?? '', at: ctx.now(), by: ctx.actor.name })
        t.drafts = t.drafts.filter((x) => x.id !== d.id)
        // 看過並採用，就是這一步好了，不用再按一次
        if (f.settles && !blockers(t, f.settles).length) t.steps[f.settles] = { status: 'done', by: ctx.actor.name, at: ctx.now() }
        done.push(d.title)
      }
      return `採用：${done.join('、')}`
    },
  }),
  'draft.drop': def({
    title: '不用 AI 填的', level: 'human', roles: PC, input: z.object({ id: z.string() }),
    run(t, i) { const d = find(t.drafts, i.id, '草稿'); t.drafts = t.drafts.filter((x) => x !== d); sortedOff(t, d.field); return `不用：${d.title}` },
  }),
  'trip.rename': def({ title: '改名稱', level: 'write', roles: PC, input: z.object({ name }), run(t, i) { t.name = i.name; return `改名：${i.name}` } }),
  'trip.settle': def({
    title: '定案', level: 'human', roles: P, input: z.object({ done: z.boolean() }),
    run(t, i, ctx) {
      if (i.done && !t.plan.length) throw new ActionError('blocked', '先排好每天行程')
      t.settled = i.done ? { by: ctx.actor.name, at: ctx.now() } : null
      return i.done ? '定案' : '打開，大家可以再改'
    },
  }),
  'trip.undo': def({
    title: '復原', level: 'write', roles: PC, input: z.object({ id: z.string().optional() }),
    run(t, i, ctx) {
      const last = lastUndoable(t), e = undoTarget(t, ctx.actor, i.id)
      if (!e) throw new ActionError('invalid', i.id ? '這一步已經復原了' : '沒有可以復原的修改')
      if (ctx.actor.role !== 'planner' && e.who !== ctx.actor.id) throw new ActionError('forbidden', `這一步是${e.by}改的`)
      if (e === last) Object.assign(t, revert(t, e.changes))
      else {
        // 中間別人又改過：不碰同一處就只復原這一步，碰到就說清楚，不蓋掉別人的
        const later = t.log.slice(t.log.indexOf(e) + 1), hit = (c: Change) => later.find((l) => l.changes.some((x) => overlap(x.path, c.path)))
        const clash = e.changes.filter((c) => !DERIVED.includes(String(c.path[0]))).map(hit).find(Boolean)
        if (clash) throw new ActionError('blocked', `之後${clash.by}又改過這裡（${clash.summary.slice(0, 20)}），請直接改`)
        Object.assign(t, revert(t, e.changes.filter((c) => !hit(c)))); reestimate(t)
      }
      return `復原：${e.summary}`
    },
  }),
  'trip.restore': def({
    title: '整趟回到那個時候', level: 'human', roles: P, input: z.object({ to: z.string(), version: z.number().int() }),
    run(t, i) {
      const at = t.log.findIndex((l) => l.id === i.to)
      if (at < 0) throw new ActionError('invalid', '找不到那個時候')
      if (t.version !== i.version) throw new ActionError('stale', '剛才又有人改了，看一下再決定')
      // 邀請不跟著回去，收回的連結不會復活
      Object.assign(t, revert(t, t.log.slice(at + 1).flatMap((l) => l.changes.filter((c) => c.path[0] !== 'invited'))))
      const left = new Set(t.members.map((m) => m.id))
      for (const k of Object.keys(t.invited)) if (!left.has(k)) delete t.invited[k]
      return `整趟回到「${t.log[at]!.summary.slice(0, 30)}」那時候`
    },
  }),

  // ── 家人和旅途中 ──
  'trip.mine': def({
    title: '依分工，我要注意什麼', level: 'read', roles: PC, input: z.object({ member: z.string().optional(), at: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d/) }), run: (t, i, ctx) => mineOf(t, self(t, i.member, ctx).id, i.at),
  }),
  'member.duty': def({
    title: '誰負責什麼', always: true, level: 'write', roles: PC, input: z.object({ member: z.string().optional(), duties: z.array(z.enum(['drive', 'scout', 'follow'])).max(3) }),
    run(t, i, ctx) {
      const m = self(t, i.member, ctx)
      if (i.duties.includes('drive') && m.age === 'kid') throw new ActionError('invalid', '小孩不能開車')
      m.duties = [...new Set(i.duties)]
      return `${m.name}：${m.duties.map((d) => DUTY[d].name).join('、') || '不分工'}`
    },
  }),
  'trip.reply': def({
    title: '看過行程後回覆', always: true, level: 'write', roles: PC, input: z.object({ member: z.string().optional(), ok: z.boolean() }),
    run(t, i, ctx) { const m = self(t, i.member, ctx); t.replies[m.id] = { ok: i.ok, at: ctx.now(), stale: false }; return `${m.name}：${i.ok ? '可以' : '想調整'}` },
  }),
  'item.mark': def({
    title: '這件事做完了或跳過', always: true, level: 'write', roles: PC, input: z.object({ id: z.string(), state: z.enum(['done', 'skip', 'open']) }),
    run(t, i, ctx) {
      const { item } = itemAt(t, i.id)
      if (i.state === 'open') delete t.progress[item.id]
      else t.progress[item.id] = { by: ctx.actor.name, at: ctx.now(), skip: i.state === 'skip' }
      return `${{ done: '完成', skip: '跳過', open: '還沒做' }[i.state]}：${item.title}`
    },
  }),

  // ── 只能由人操作 ──
  'member.invite': def({
    title: '邀請旅伴', level: 'human', roles: P, input: z.object({ member: z.string() }),
    run(t, i, ctx) { const m = find(t.members, i.member, '旅伴'); t.invited[m.id] ??= ctx.now(); return `邀請${m.name}` },
  }),
  // 伺服器只認邀請之後發出的連結，所以收回後舊連結全部失效；復原就恢復
  'member.uninvite': def({
    title: '收回邀請', level: 'human', roles: P, input: z.object({ member: z.string() }),
    run(t, i) { const m = find(t.members, i.member, '旅伴'); delete t.invited[m.id]; return `收回${m.name}的連結` },
  }),
  'share.preview': def({ title: '做出分享版', level: 'human', roles: P, input: z.object({ cost: z.boolean().default(true) }), run: (t, i) => shareOf(t, i.cost) }),
  'trip.export': def({ title: '匯出整趟行程', level: 'human', roles: P, input: none, run: (t) => structuredClone(t) }),
}
/** 重要程度由人決定：人改過就用人的。 */
const leveled = (c: Call, lv?: 'must' | 'want' | 'ref'): Call => (lv && c.name === 'hope.add' ? { ...c, input: { ...(c.input as object), level: lv } } : c)
/** 看過草稿，這個來源就算整理過，不再催。 */
function sortedOff(t: Trip, field: string) { const h = t.hopes.find((x) => field === sortField(x.id)); if (h) h.sorted = true }
/** 試算用的編號，不會存下來。 */
const trial = () => { let n = 0; return () => `try-${n++}` }
/** 草稿填好之後，有人改過它要寫的地方。 */
export const draftMoved = (t: Trip, d: Draft) => d.options.some((o) => o.calls.some((c) => clash(t, c.name, c.input, d.seen, '') !== null))
/** 採用這個選項真的會改什麼；用不了就是 null。畫面顯示這個，不只看 AI 怎麼說。 */
export function draftEffect(t: Trip, d: Draft, option: number, ctx: Ctx): string[] | null {
  try { return batch(t, d.options[option]!.calls, { ...ctx, via: 'ai', newId: trial() }).summaries } catch { return null }
}
const stationName = (t: Trip, id: StationId) => nameOf(t.template, id)

export function lastUndoable(t: Trip): LogEntry | undefined {
  const undone = new Set(t.log.map((l) => l.undoes))
  return t.log.findLast((l) => !l.undoes && l.changes.length && !undone.has(l.id))
}
/** 為什麼選這裡：照當時選的條件自動記下來。 */
function whyOf(t: Trip, id: string): string {
  const c = compare(t).find((x) => x.place.id === id)!, h = c.place.hours
  return [c.fits.filter((f) => f.ok).map((f) => WISH_WORD[f.wish]).join('、'), h && `飛 ${h[0]} 小時起`, c.range && `約 ${Math.round(c.range[0] / 1e4 * 10) / 10}–${Math.round(c.range[1] / 1e4 * 10) / 10} 萬`].filter(Boolean).join('，')
}
/** 這幾欄是系統算出來的，復原時不算衝突。 */
const DERIVED = ['ranges', 'steps', 'replies', 'costs', 'groups']
const overlap = (a: Change['path'], b: Change['path']) => a.slice(0, b.length).every((x, i) => x === b[i])
/** 要復原哪一步：有指定就那一步；家人預設是自己最後改的。 */
function undoTarget(t: Trip, actor: Actor, id?: string): LogEntry | undefined {
  const undone = new Set(t.log.map((l) => l.undoes))
  return t.log.findLast((l) => !l.undoes && l.changes.length && !undone.has(l.id) && (id ? l.id === id : actor.role === 'planner' || l.who === actor.id))
}
/** 回到那個時候，會一起還原掉誰的幾個修改。 */
export function restoreCost(t: Trip, to: string): { by: string; n: number }[] {
  const n = new Map<string, number>()
  for (const l of t.log.slice(t.log.findIndex((x) => x.id === to) + 1)) if (l.changes.length) n.set(l.by, (n.get(l.by) ?? 0) + 1)
  return [...n].map(([by, k]) => ({ by, n: k }))
}
/** 這一站還不能確認的原因。 */
export function blockers(t: Trip, s: StationId): string[] {
  const out: string[] = []
  if (!t.stops.length) out.push('先選一個地方')
  if ((s === 'route' || s === 'ready') && !t.start) out.push('還沒選出發日')
  if ((s === 'daily' || s === 'ready') && t.plan.length !== t.days) out.push(`行程有 ${t.plan.length} 天，旅行是 ${t.days} 天`)
  // 直接填了總額的也算處理過
  const unpicked = s === 'book' ? openSlots(t).filter((x) => { const c = t.costs[x.kind]; return !c || c.status === 'estimate' || c.basis === OFFER_BASIS }).length : 0
  if (unpicked) out.push(`還有 ${unpicked} 段沒選`)
  const wanted = s === 'daily' ? mustLeft(t) : []
  if (wanted[0]) out.push(`「${hopeTitle(wanted[0]).slice(0, 10)}」${wanted.length > 1 ? `等 ${wanted.length} 個` : ''}一定要的還沒排`)
  if (s === 'ready') {
    const left = OPEN_STATIONS.slice(0, -1).filter((x) => !['done', 'skipped'].includes(t.steps[x].status))
    if (left.length) out.push(`前面還有 ${left.length} 步沒做`)
  }
  // 漏了就走不成的事只在出門前收一次，略過的站也算；規劃途中不用勾
  const open = s === 'ready' ? OPEN_STATIONS.reduce((n, x) => n + mustOpen(t, x).length, 0) : 0
  if (open) out.push(`還有 ${open} 項沒勾`)
  return out
}

/** 以前只能選一種 */
export const oldWish = (x: object): Wish[] => { const w = (x as { wish?: Wish }).wish; return w ? [w] : [] }
/** 舊的存檔補上後來才有的欄位。 */
export const upgrade = (t: Trip): Trip => ({ ...t, wishes: t.wishes ?? oldWish(t), hopes: t.hopes ?? [], invited: t.invited ?? {}, replies: t.replies ?? {}, progress: t.progress ?? {}, watch: t.watch ?? oldCares(t), facts: t.facts ?? {}, maxHours: t.maxHours ?? null, month: t.month ?? null, kidShare: t.kidShare ?? {}, settled: t.settled ?? null, drafts: t.drafts ?? [], sources: t.sources ?? {}, entry: t.entry ?? {}, offers: t.offers ?? [], best: t.best ?? {}, eats: t.eats ?? [], saved: t.saved ?? [], passport: t.passport ?? HOME_PASSPORT })

export function createTrip(input: { name?: string; example?: boolean }, ctx: Ctx, summary = '開始規劃'): Trip {
  const at = ctx.now()
  const t: Trip = {
    id: ctx.newId(), name: input.name?.trim() || NEW_NAME, example: !!input.example, template: LATEST_TEMPLATE, version: 1,
    members: [], days: 5, wishes: [], watch: {}, facts: {}, maxHours: null, month: null, kidShare: {}, settled: null, start: '', cap: null, groups: [], shortlist: [], votes: {}, stops: [], costs: {}, ranges: [],
    steps: Object.fromEntries(STATIONS.map((s) => [s, { status: 'todo' }])) as Trip['steps'],
    checks: {}, decisions: [], spots: [], hopes: [], plan: [], deadlines: [], offers: [], best: {}, eats: [], saved: [], proposals: [], drafts: [], sources: {}, entry: {}, passport: HOME_PASSPORT, invited: {}, replies: {}, progress: {}, log: [],
  }
  resize(t, { adult: 2, elder: 0, kid: 0 }, ctx)
  t.log.push({ id: ctx.newId(), at, by: ctx.actor.name, who: ctx.actor.id, role: ctx.actor.role, via: ctx.via, action: 'trip.create', summary, changes: [] })
  return t
}

function resolve(call: Call, ctx: Ctx) {
  // AI 看不到只限人工的功能，所以回答和「沒有這個功能」一樣
  const a = Object.hasOwn(ACTIONS, call.name) ? ACTIONS[call.name] : undefined
  if (!a || (ctx.via === 'ai' && a.level === 'human')) throw new ActionError('unknown', '沒有這個功能')
  if (!a.roles.includes(ctx.actor.role)) throw new ActionError('forbidden', '你沒有這個權限')
  const parsed = a.input.safeParse(call.input ?? {})
  if (!parsed.success) throw new ActionError('invalid', `「${a.title}」的內容不對：${parsed.error.issues.map((i) => i.path.join('.') || i.code).join('、')}`)
  return { a, input: parsed.data }
}
/** 這天的主題是用景點名字排出來的，搬走或拿掉就跟著拿掉，不然分享版還會寫。 */
function untitle(d: Trip['plan'][number], name: string) { const all = d.title.split('、'), rest = all.filter((x) => x !== name); if (rest.length < all.length) d.title = rest.join('、') || '自由活動' }
const NEW_NAME = '新旅行'
const autoName = (t: Trip) => (t.stops.length ? `${t.stops.slice(0, 2).map((s) => s.name).join('、')}${t.stops.length > 2 ? `等 ${t.stops.length} 站` : ''} ${t.days} 天`.slice(0, 60) : NEW_NAME)
function apply(trip: Trip, call: Call, ctx: Ctx): { trip: Trip; result: unknown } {
  const { a, input } = resolve(call, ctx)
  if ((a.level === 'write' || a.level === 'draft') && trip.settled && !a.always && ctx.actor.role !== 'planner') throw new ActionError('forbidden', '已經定案，想改就提議')
  const draft = structuredClone(trip)
  const result = a.run(draft, input, ctx)
  if (a.level === 'read') return { trip, result }
  // 還沒取名的，跟著地方和天數叫；人改過就不再動
  if (draft.stops.length && draft.name === trip.name && [NEW_NAME, autoName(trip)].includes(trip.name)) draft.name = autoName(draft)
  if (a.level !== 'draft') for (const id of tidyEats(draft)) clearItemChecks(draft, id)
  const r = range(draft)
  const last = draft.ranges.at(-1)
  if (call.name !== 'trip.undo' && call.name !== 'trip.restore' && r[1] && (!last || last.range[0] !== r[0] || last.range[1] !== r[1])) {
    const next = { station: statusOf(draft).next?.id ?? 'ready', range: r, at: ctx.now() }
    // 同一站的微調只留最後一筆
    if (last?.station === next.station) draft.ranges[draft.ranges.length - 1] = next
    else draft.ranges.push(next)
  }
  const { log: _a, version: _b, ...before } = trip
  const { log: _c, version: _d, ...after } = draft
  const changes = diff(before, after)
  if (!changes.length) return { trip, result }
  const entry: LogEntry = {
    id: ctx.newId(), at: ctx.now(), by: ctx.actor.name, who: ctx.actor.id, role: ctx.actor.role, via: ctx.via, action: call.name, summary: String(result), changes,
    ...(call.name === 'trip.undo' ? { undoes: undoTarget(trip, ctx.actor, (input as { id?: string }).id)!.id } : {}),
  }
  draft.log = [...trip.log, entry]
  draft.version = trip.version + 1
  return { trip: draft, result }
}

/** 唯一的執行入口。AI 的修改一律要走 preview 再 confirm。 */
export function execute(trip: Trip, name: string, input: unknown, ctx: Ctx) {
  if (ctx.via === 'ai' && ACTIONS[name]?.level === 'write') throw new ActionError('confirm', '修改前要先讓人看過')
  return apply(trip, { name, input }, ctx)
}
/** 整份換掉的修改：在我看過之後，別人也改了同一欄，就先請人再看一次。seen 是我看過、別人最後的那筆紀錄。 */
export function clash(trip: Trip, name: string, input: unknown, seen: string, actor: string): string | null {
  const a = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined, at = trip.log.findIndex((l) => l.id === seen)
  const ok = a?.whole && at >= 0 && a.input.safeParse(input ?? {})
  if (!ok || !ok.success) return null
  const keys = a!.whole!(ok.data) as string[]
  return trip.log.slice(at + 1).findLast((l) => l.who !== actor && l.changes.some((c) => keys.includes(String(c.path[0]))))?.by ?? null
}
/** 我看過、別人改的最後一筆；沒有就用第一筆。 */
export const seenOf = (t: Trip, actor: string) => (t.log.findLast((l) => l.who !== actor) ?? t.log[0])?.id ?? ''
export interface Preview { calls: Call[]; version: number; summaries: string[]; changes: Change[] }
/** AI 提出的一整批修改：先試算，不存。 */
export function preview(trip: Trip, calls: Call[], ctx: Ctx): Preview {
  const { next, summaries } = batch(trip, calls, ctx)
  const { log: _a, version: _b, ...before } = trip
  const { log: _c, version: _d, ...after } = next
  return { calls: structuredClone(calls), version: trip.version, summaries, changes: diff(before, after) }
}
/** 人按一次確認，整批執行；任何一項不行就全部不做。行程中途變了就要重看。 */
export function confirm(trip: Trip, p: Preview, ctx: Ctx): Trip {
  if (p.version !== trip.version) throw new ActionError('stale', '行程剛才改過，請再看一次')
  return batch(trip, p.calls, ctx).next
}
function batch(trip: Trip, calls: Call[], ctx: Ctx) {
  let next = trip
  const summaries: string[] = []
  for (const c of calls) {
    if (resolve(c, ctx).a.level !== 'write') throw new ActionError('invalid', '這一批只能放修改')
    const r = apply(next, c, ctx)
    next = r.trip
    summaries.push(String(r.result))
  }
  return { next, summaries }
}

/** 給 AI 的功能清單：依提問的人的權限產生，不含只限人工的功能。 */
export function catalog(role: Role) {
  return Object.entries(ACTIONS).filter(([, a]) => a.level !== 'human' && a.roles.includes(role))
    .map(([name, a]) => ({ name, description: a.title, level: a.level, inputSchema: z.toJSONSchema(a.input, { io: 'input' }) }))
}
