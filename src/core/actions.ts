import { z } from 'zod'
import { diff, revert } from './diff'
import { compare, estimate, legsOf } from './estimate'
import { DUTY, mineOf } from './duty'
import { hopeList, hopeState, hopeTitle, LEVEL_NAME, mustLeft, unplaced, urlIn } from './hopes'
import { PLACES, PLACES_BASIS, PLACES_CHECKED_AT, placeOf } from './places'
import { overviewOf } from './overview'
import { scaffold } from './scaffold'
import { nowOf, weatherOf } from './road'
import { shareOf } from './share'
import { budget, range, statusOf } from './status'
import { checksFor, LATEST_TEMPLATE, mustOpen, OPEN_STATIONS, openChecks, prepChecks, STATIONS, templateOf } from './template'
import type { Change, LogEntry, Member, Role, StationId, Trip, Via, Wish } from './types'

/**
 * 功能清單：畫面按鈕和 AI 都只能透過這裡讀寫行程。
 * read  查詢，直接回答
 * write 可復原的修改；AI 要先列出差異，人確認後才執行
 * human 只能由人在畫面上操作（邀請、分享、匯出），AI 看不到也叫不動
 */
export type Level = 'read' | 'write' | 'human'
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
  /** 直接修改傳入的副本；回傳給人看的一句話，或查詢結果 */
  run(trip: Trip, input: z.output<S>, ctx: Ctx): unknown
}
const def = <S extends z.ZodType>(a: Action<S>) => a as unknown as Action

const P: Role[] = ['planner']
const PC: Role[] = ['planner', 'companion']
const ALL: Role[] = ['planner', 'companion', 'viewer']

const text = (max = 200) => z.string().trim().max(max)
const name = text(60).min(1)
const count = (max: number) => z.number().int().min(0).max(max)
const money = z.number().min(0).max(100_000_000)
const date = z.union([z.literal(''), z.iso.date()])
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const station = z.enum(OPEN_STATIONS as [StationId, ...StationId[]])
const costKey = z.enum(['move', 'stay', 'food', 'ticket', 'other'])
const costs = z.partialRecord(costKey, money)
const wish = z.enum(['food', 'city', 'culture', 'nature', 'sea', 'snow', 'park', 'animal', 'spa'])
const placeId = z.enum(PLACES.map((p) => p.id) as [string, ...string[]])
const dayKind = z.enum(['move', 'main', 'easy', 'rest'])
const level = z.enum(['must', 'want', 'ref'])
const none = z.object({})
const itemFields = {
  time, title: name, why: text(), cost: costs, prep: z.array(name).max(20), onDay: z.array(name).max(20), backup: text(), fixed: z.boolean(),
}
const STATUS_NAME = { estimate: '估計', checked: '已查價', booked: '已訂', actual: '實際' }
export const COST_NAME = { move: '交通', stay: '住宿', food: '吃飯', ticket: '門票', other: '其他' }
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
}
/** 還沒查價的項目依最新條件重算；查過或訂好的不動。 */
function reestimate(trip: Trip) {
  const est = trip.stops.length ? estimate(legsOf(trip), trip.members) : null
  for (const k of costKey.options) {
    if (trip.costs[k] && trip.costs[k].status !== 'estimate') continue
    const r = est?.[k]
    if (r) trip.costs[k] = { range: r, status: 'estimate', basis: PLACES_BASIS, source: '', checkedAt: PLACES_CHECKED_AT }
    else delete trip.costs[k]
  }
}
function resize(trip: Trip, want: { adult: number; elder: number; kid: number }, ctx: Ctx) {
  const next: Member[] = []
  for (const age of ['adult', 'elder', 'kid'] as const) {
    const have = trip.members.filter((m) => m.age === age)
    for (let i = 0; i < want[age]; i++) next.push(have[i] ?? { id: ctx.newId(), name: `${AGE_NAME[age]} ${i + 1}`, age, needs: [] })
  }
  trip.members = next
  const ids = new Set(next.map((m) => m.id))
  for (const m of [trip.votes, trip.invited, trip.replies]) for (const k of Object.keys(m)) if (!ids.has(k)) delete m[k]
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
  'trip.weather': def({ title: '某一天的天氣（模擬）', level: 'read', roles: ALL, input: z.object({ day: z.number().int().min(1).max(60) }), run: (t, i) => weatherOf(t, i.day) }),
  'places.compare': def({
    title: '比較去哪裡', level: 'read', roles: ALL, input: z.object({ budget: money.nullable().default(null) }),
    run: (t, i) => compare(t.members, t.days, t.wishes, i.budget ?? t.cap),
  }),

  'hope.list': def({ title: '許願和參考來源，排進去了沒', level: 'read', roles: PC, input: none, run: (t) => hopeList(t) }),
  'plan.unplaced': def({ title: '還有什麼沒排進行程', level: 'read', roles: PC, input: none, run: (t) => unplaced(t) }),

  // ── 許願和參考 ──
  'hope.add': def({
    title: '許願或加參考來源', level: 'write', roles: PC,
    input: z.object({ text: text(2000).default(''), shot: z.string().regex(/^[\w-]{0,40}$/).default(''), level: level.default('want') }),
    run(t, i, ctx) {
      if (!i.text && !i.shot) throw new ActionError('invalid', '先說一句話、貼連結或放截圖')
      if (i.level === 'must' && ctx.actor.role !== 'planner') throw new ActionError('forbidden', '「一定要」由規劃者決定')
      if (t.hopes.length >= 200) throw new ActionError('invalid', '最多 200 個，先整理一下')
      const url = urlIn(i.text)
      t.hopes.push({ id: ctx.newId(), kind: i.shot ? 'shot' : url ? 'link' : 'hint', text: i.text, url, shot: i.shot, level: i.level, by: ctx.actor.name, at: ctx.now(), done: false })
      if (i.level === 'must') touch(t, 'daily')
      return `${LEVEL_NAME[i.level]}：${hopeTitle(t.hopes.at(-1)!)}`
    },
  }),
  'hope.update': def({
    title: '改許願的重要程度', level: 'write', roles: P, input: z.object({ id: z.string(), text: text(2000).optional(), level: level.optional(), done: z.boolean().optional() }),
    run(t, { id, ...i }) {
      const h = find(t.hopes, id, '願望')
      if (i.text === '' && !h.shot) throw new ActionError('invalid', '內容不能空白')
      Object.assign(h, i)
      if (i.text !== undefined) { h.url = urlIn(i.text); if (!h.shot) h.kind = h.url ? 'link' : 'hint' }
      if (h.level === 'must' && hopeState(t, h) !== 'placed') touch(t, 'daily')
      return `${LEVEL_NAME[h.level]}：${hopeTitle(h)}${h.done ? '（已滿足）' : ''}`
    },
  }),
  'hope.pick': def({
    title: '從參考來源挑出景點', level: 'write', roles: P, input: z.object({ id: z.string(), name, type: z.enum(['sight', 'food']).default('sight') }),
    run(t, i, ctx) {
      const h = find(t.hopes, i.id, '願望')
      if (t.spots.some((s) => s.name === i.name)) throw new ActionError('invalid', `${i.name}已經在清單裡`)
      t.spots.push({ id: ctx.newId(), name: i.name, type: i.type, kind: h.level === 'must' ? 'must' : 'maybe', rain: false, note: '', from: h.id })
      touch(t, 'sights')
      return `加入${i.name}`
    },
  }),
  'hope.remove': def({
    title: '拿掉願望', level: 'write', roles: P, input: z.object({ id: z.string() }),
    run(t, i) { const h = find(t.hopes, i.id, '願望'); t.hopes = t.hopes.filter((x) => x !== h); return `拿掉：${hopeTitle(h)}` },
  }),

  // ── 挑國家 ──
  'trip.setBasics': def({
    title: '誰去、幾天、想要什麼', level: 'write', roles: P,
    input: z.object({ adult: count(30), elder: count(20), kid: count(30), days: z.number().int().min(1).max(60), wishes: z.array(wish).max(3) }).partial(),
    run(t, i, ctx) {
      const have = { adult: 0, elder: 0, kid: 0 }
      for (const m of t.members) have[m.age]++
      const want = { adult: i.adult ?? have.adult, elder: i.elder ?? have.elder, kid: i.kid ?? have.kid }
      if (want.adult + want.elder < 1) throw new ActionError('invalid', '至少要有一位大人或長輩')
      resize(t, want, ctx)
      if (i.days && i.days !== t.days) {
        t.days = i.days
        // 晚數跟著天數走，差額放在最後一站
        const last = t.stops.at(-1)
        if (last) last.nights = Math.max(0, i.days - 1 - t.stops.slice(0, -1).reduce((n, s) => n + s.nights, 0))
      }
      if (i.wishes) t.wishes = [...new Set(i.wishes)]
      suggestGroups(t); reestimate(t); touch(t, 'pick')
      return `${t.members.length} 人、${t.days} 天`
    },
  }),
  'place.shortlist': def({
    title: '留下候選', level: 'write', roles: P, input: z.object({ places: z.array(placeId).max(3) }),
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
    title: '決定去哪裡', level: 'write', roles: P, input: z.object({ place: placeId, reason: text().default('') }),
    run(t, i, ctx) {
      const p = placeOf(i.place)
      t.stops = [{ id: ctx.newId(), place: p.id, name: p.name, nights: Math.max(0, t.days - 1) }]
      const rejected = t.shortlist.filter((x) => x !== p.id).map((x) => placeOf(x).name).join('、')
      const votes = Object.values(t.votes).filter((v) => v === p.id).length
      t.decisions.push({ id: ctx.newId(), station: 'pick', choice: p.name, rejected, reason: i.reason, source: votes ? `${votes} 票，資料查於 ${PLACES_CHECKED_AT}` : `資料查於 ${PLACES_CHECKED_AT}`, at: ctx.now(), by: ctx.actor.name })
      suggestGroups(t); reestimate(t); touch(t, 'pick')
      return `去${p.name}`
    },
  }),

  // ── 同行需求 ──
  'member.update': def({
    title: '旅伴的稱呼和需求', level: 'write', roles: P, input: z.object({ member: z.string(), name: name.optional(), needs: z.array(name).max(12).optional() }),
    run(t, i) {
      const m = find(t.members, i.member, '旅伴')
      if (i.name) m.name = i.name
      if (i.needs) { m.needs = [...new Set(i.needs)]; touch(t, 'needs') }
      return `更新${m.name}`
    },
  }),
  'groups.set': def({
    title: '這趟的狀況', level: 'write', roles: P, input: z.object({ groups: z.array(z.string()).max(20) }),
    run(t, i) {
      const all = templateOf(t.template).groups
      if (i.groups.some((g) => !all.some((x) => x.id === g))) throw new ActionError('invalid', '沒有這個檢查組')
      t.groups = all.map((g) => g.id).filter((g) => i.groups.includes(g))
      // 多了沒做過的檢查，已確認的站要再看一次
      for (const s of STATIONS) if (t.steps[s].status === 'done' && mustOpen(t, s).length) t.steps[s] = { status: 'recheck' }
      return `檢查組：${all.filter((g) => t.groups.includes(g.id)).map((g) => g.name).join('、') || '無'}`
    },
  }),

  // ── 日期與路線 ──
  'trip.setStart': def({ title: '出發日', level: 'write', roles: P, input: z.object({ start: date }), run(t, i) { t.start = i.start; touch(t, 'route'); return i.start ? `${i.start} 出發` : '日期未定' } }),
  'stops.set': def({
    title: '住哪裡、各幾晚', level: 'write', roles: P,
    input: z.object({ stops: z.array(z.object({ id: z.string().optional(), place: placeId, name, nights: z.number().int().min(0).max(60) })).min(1).max(20) }),
    run(t, i, ctx) {
      t.stops = i.stops.map((s) => ({ ...s, id: s.id ?? ctx.newId() }))
      t.days = t.stops.reduce((n, s) => n + s.nights, 0) + 1
      suggestGroups(t); reestimate(t); touch(t, 'route')
      return t.stops.map((s) => `${s.name} ${s.nights} 晚`).join('、')
    },
  }),
  'cap.set': def({ title: '預算上限', level: 'write', roles: P, input: z.object({ cap: money.nullable() }), run(t, i) { t.cap = i.cap; return i.cap === null ? '不設上限' : `上限 ${i.cap.toLocaleString('en-US')} 元` } }),

  // ── 交通與住宿 ──
  'cost.set': def({
    title: '記下金額', level: 'write', roles: P,
    input: z.object({ key: costKey, low: money, high: money.optional(), status: z.enum(['checked', 'booked', 'actual']), source: text(500).default('') }),
    run(t, i, ctx) {
      const high = i.high ?? i.low
      if (high < i.low) throw new ActionError('invalid', '最高金額不能比最低少')
      t.costs[i.key] = { range: [i.low, high], status: i.status, basis: '', source: i.source, checkedAt: ctx.now().slice(0, 10) }
      if (i.status !== 'actual' && t.steps.ready.status === 'done') t.steps.ready = { status: 'recheck' }
      return `${COST_NAME[i.key]}${STATUS_NAME[i.status]} ${i.low.toLocaleString('en-US')}${high > i.low ? `–${high.toLocaleString('en-US')}` : ''} 元`
    },
  }),
  'deadline.add': def({
    title: '加一個期限', level: 'write', roles: P, input: z.object({ title: name, date: z.iso.date(), ifMissed: text().default('') }),
    run(t, i, ctx) { t.deadlines.push({ id: ctx.newId(), ...i }); t.deadlines.sort((a, b) => a.date.localeCompare(b.date)); return `期限：${i.title}` },
  }),
  'deadline.remove': def({ title: '拿掉期限', level: 'write', roles: P, input: z.object({ id: z.string() }), run(t, i) { const d = find(t.deadlines, i.id, '期限'); t.deadlines = t.deadlines.filter((x) => x !== d); return `拿掉期限：${d.title}` } }),

  // ── 景點取捨 ──
  'spot.add': def({
    title: '加景點或餐廳', level: 'write', roles: P,
    input: z.object({ name, type: z.enum(['sight', 'food']).default('sight'), kind: z.enum(['must', 'maybe']).default('maybe'), rain: z.boolean().default(false), note: text().default('') }),
    run(t, i, ctx) { t.spots.push({ id: ctx.newId(), ...i }); touch(t, 'sights'); return `加入${i.name}` },
  }),
  'spot.update': def({
    title: '改景點或餐廳', level: 'write', roles: P,
    input: z.object({ id: z.string(), kind: z.enum(['must', 'maybe']).optional(), rain: z.boolean().optional(), note: text().optional() }),
    run(t, { id, ...i }) { const s = find(t.spots, id, '景點'); Object.assign(s, i); touch(t, 'sights'); return `更新${s.name}` },
  }),
  'spot.remove': def({ title: '拿掉景點或餐廳', level: 'write', roles: P, input: z.object({ id: z.string() }), run(t, i) { const s = find(t.spots, i.id, '景點'); t.spots = t.spots.filter((x) => x !== s); touch(t, 'sights'); return `拿掉${s.name}` } }),

  // ── 每日行程 ──
  'plan.scaffold': def({
    title: '先排一版', level: 'write', roles: P, input: none,
    run(t, _i, ctx) {
      const missing = t.days - t.plan.length
      if (missing <= 0) throw new ActionError('invalid', '每一天都有了')
      t.plan = scaffold(t, ctx.newId)
      touch(t, 'daily')
      return `排出 ${missing} 天的初版`
    },
  }),
  'day.add': def({
    title: '加一天', level: 'write', roles: P, input: z.object({ kind: dayKind, title: name, note: text().default(''), cost: costs.default({}) }),
    run(t, i, ctx) { if (t.plan.length >= 60) throw new ActionError('invalid', '最多 60 天'); t.plan.push({ id: ctx.newId(), ...i, items: [] }); touch(t, 'daily'); return `第 ${t.plan.length} 天：${i.title}` },
  }),
  'day.update': def({
    title: '改這一天', level: 'write', roles: P, input: z.object({ id: z.string(), kind: dayKind.optional(), title: name.optional(), note: text().optional(), cost: costs.optional() }),
    run(t, { id, ...i }) { const d = dayAt(t, id); Object.assign(d, i); touch(t, 'daily'); return `更新：${d.title}` },
  }),
  'day.swap': def({
    title: '兩天對調', level: 'write', roles: P, input: z.object({ a: z.string(), b: z.string() }),
    run(t, i) {
      const a = t.plan.indexOf(dayAt(t, i.a)), b = t.plan.indexOf(dayAt(t, i.b))
      ;[t.plan[a], t.plan[b]] = [t.plan[b]!, t.plan[a]!]
      touch(t, 'daily')
      return `第 ${a + 1} 天和第 ${b + 1} 天對調`
    },
  }),
  'day.remove': def({
    title: '拿掉這一天', level: 'write', roles: P, input: z.object({ id: z.string() }),
    run(t, i) { const d = dayAt(t, i.id); d.items.forEach((x) => clearItemChecks(t, x.id)); t.plan = t.plan.filter((x) => x !== d); touch(t, 'daily'); return `拿掉：${d.title}` },
  }),
  'item.add': def({
    title: '加一件事', level: 'write', roles: P,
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
    title: '改一件事', level: 'write', roles: P, input: z.object(itemFields).partial().extend({ id: z.string() }),
    run(t, { id, ...i }) {
      const { day, item } = itemAt(t, id)
      if (i.prep && i.prep.join('\n') !== item.prep.join('\n')) clearItemChecks(t, id)
      Object.assign(item, i); day.items.sort(byTime); touch(t, 'daily')
      return `更新：${item.title}`
    },
  }),
  'item.useBackup': def({
    title: '換成備案', level: 'write', roles: P, input: z.object({ id: z.string() }),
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
  'item.remove': def({
    title: '拿掉一件事', level: 'write', roles: P, input: z.object({ id: z.string() }),
    run(t, i) { const { day, item } = itemAt(t, i.id); clearItemChecks(t, item.id); day.items = day.items.filter((x) => x !== item); touch(t, 'daily'); return `拿掉：${item.title}` },
  }),

  // ── 確認、決定、提案 ──
  'check.set': def({
    title: '打勾', level: 'write', roles: PC, input: z.object({ id: z.string(), done: z.boolean() }),
    run(t, i, ctx) {
      const all = [...STATIONS.flatMap((s) => checksFor(t, s).map((c) => ({ ...c, s }))), ...prepChecks(t).map((c) => ({ ...c, s: 'ready' as StationId }))]
      const c = all.find((x) => x.id === i.id)
      if (!c) throw new ActionError('invalid', '找不到這個檢查項目')
      if (i.done) t.checks[i.id] = { by: ctx.actor.name, at: ctx.now() }
      else { delete t.checks[i.id]; if (t.steps[c.s].status === 'done') t.steps[c.s] = { status: 'recheck' } }
      return `${i.done ? '完成' : '取消'}：${c.text}`
    },
  }),
  'station.confirm': def({
    title: '確認這一站', level: 'write', roles: PC, input: z.object({ station }),
    run(t, i, ctx) {
      const why = blockers(t, i.station)
      if (why.length) throw new ActionError('blocked', why.join('、'))
      t.steps[i.station] = { status: 'done', by: ctx.actor.name, at: ctx.now() }
      return `確認：${stationName(t, i.station)}`
    },
  }),
  'station.skip': def({
    title: '先略過，之後再確認', level: 'write', roles: P, input: z.object({ station }),
    run(t, i, ctx) {
      if (i.station === 'ready') throw new ActionError('blocked', '出門前確認不能略過')
      if (i.station === 'pick' && !t.stops.length) throw new ActionError('blocked', '先選一個地方')
      t.steps[i.station] = { status: 'skipped', by: ctx.actor.name, at: ctx.now() }
      return `略過：${stationName(t, i.station)}`
    },
  }),
  'decision.add': def({
    title: '記一個決定', level: 'write', roles: P, input: z.object({ station, choice: name, rejected: text().default(''), reason: text().default(''), source: text(500).default('') }),
    run(t, i, ctx) { t.decisions.push({ id: ctx.newId(), ...i, at: ctx.now(), by: ctx.actor.name }); return `決定：${i.choice}` },
  }),
  'proposal.add': def({
    title: '提議', level: 'write', roles: PC, input: z.object({ text: text(300).min(1) }),
    run(t, i, ctx) { t.proposals.push({ id: ctx.newId(), by: ctx.actor.name, text: i.text, at: ctx.now(), status: 'open' }); return `提議：${i.text}` },
  }),
  'proposal.answer': def({
    title: '回覆提議', level: 'write', roles: P, input: z.object({ id: z.string(), accept: z.boolean() }),
    run(t, i) { const p = find(t.proposals, i.id, '提議'); p.status = i.accept ? 'accepted' : 'declined'; return `${i.accept ? '採用' : '不採用'}：${p.text}` },
  }),
  'trip.rename': def({ title: '改名稱', level: 'write', roles: P, input: z.object({ name }), run(t, i) { t.name = i.name; return `改名：${i.name}` } }),
  'trip.undo': def({
    title: '復原上一步', level: 'write', roles: P, input: none,
    run(t) {
      const last = lastUndoable(t)
      if (!last) throw new ActionError('invalid', '沒有可以復原的修改')
      Object.assign(t, revert(t, last.changes))
      return `復原：${last.summary}`
    },
  }),

  // ── 家人和旅途中 ──
  'trip.mine': def({
    title: '依分工，我要注意什麼', level: 'read', roles: PC, input: z.object({ member: z.string().optional(), at: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d/) }), run: (t, i, ctx) => mineOf(t, self(t, i.member, ctx).id, i.at),
  }),
  'member.duty': def({
    title: '誰負責什麼', level: 'write', roles: PC, input: z.object({ member: z.string().optional(), duties: z.array(z.enum(['drive', 'scout', 'follow'])).max(3) }),
    run(t, i, ctx) {
      const m = self(t, i.member, ctx)
      if (i.duties.includes('drive') && m.age === 'kid') throw new ActionError('invalid', '小孩不能開車')
      m.duties = [...new Set(i.duties)]
      return `${m.name}：${m.duties.map((d) => DUTY[d].name).join('、') || '不分工'}`
    },
  }),
  'trip.reply': def({
    title: '看過行程後回覆', level: 'write', roles: PC, input: z.object({ member: z.string().optional(), ok: z.boolean() }),
    run(t, i, ctx) { const m = self(t, i.member, ctx); t.replies[m.id] = { ok: i.ok, at: ctx.now(), stale: false }; return `${m.name}：${i.ok ? '可以' : '想調整'}` },
  }),
  'item.mark': def({
    title: '這件事做完了或跳過', level: 'write', roles: PC, input: z.object({ id: z.string(), state: z.enum(['done', 'skip', 'open']) }),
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
const stationName = (t: Trip, id: StationId) => templateOf(t.template).stations.find((s) => s.id === id)!.name

export function lastUndoable(t: Trip): LogEntry | undefined {
  const undone = new Set(t.log.map((l) => l.undoes))
  return t.log.findLast((l) => !l.undoes && l.changes.length && !undone.has(l.id))
}
/** 這一站還不能確認的原因。 */
export function blockers(t: Trip, s: StationId): string[] {
  const out: string[] = []
  if (!t.stops.length) out.push('先選一個地方')
  if (s === 'route' && !t.start) out.push('還沒選出發日')
  if ((s === 'daily' || s === 'ready') && t.plan.length !== t.days) out.push(`行程有 ${t.plan.length} 天，旅行是 ${t.days} 天`)
  const wanted = s === 'daily' ? mustLeft(t) : []
  if (wanted[0]) out.push(`「${hopeTitle(wanted[0]).slice(0, 10)}」${wanted.length > 1 ? `等 ${wanted.length} 個` : ''}一定要的還沒排`)
  if (s === 'ready') {
    const left = OPEN_STATIONS.slice(0, -1).filter((x) => !['done', 'skipped'].includes(t.steps[x].status))
    if (left.length) out.push(`前面還有 ${left.length} 站沒確認`)
  }
  // 出門前把每一站漏了就走不成的事再收一次，略過的站也算
  const open = (s === 'ready' ? OPEN_STATIONS : [s]).reduce((n, x) => n + mustOpen(t, x).length, 0)
  if (open) out.push(`還有 ${open} 項沒勾`)
  return out
}

/** 以前只能選一種 */
export const oldWish = (x: object): Wish[] => { const w = (x as { wish?: Wish }).wish; return w ? [w] : [] }
/** 舊的存檔補上後來才有的欄位。 */
export const upgrade = (t: Trip): Trip => ({ ...t, wishes: t.wishes ?? oldWish(t), hopes: t.hopes ?? [], invited: t.invited ?? {}, replies: t.replies ?? {}, progress: t.progress ?? {} })

export function createTrip(input: { name?: string; example?: boolean }, ctx: Ctx, summary = '開始規劃'): Trip {
  const at = ctx.now()
  const t: Trip = {
    id: ctx.newId(), name: input.name?.trim() || '新旅行', example: !!input.example, template: LATEST_TEMPLATE, version: 1,
    members: [], days: 5, wishes: [], start: '', cap: null, groups: [], shortlist: [], votes: {}, stops: [], costs: {}, ranges: [],
    steps: Object.fromEntries(STATIONS.map((s) => [s, { status: 'todo' }])) as Trip['steps'],
    checks: {}, decisions: [], spots: [], hopes: [], plan: [], deadlines: [], proposals: [], invited: {}, replies: {}, progress: {}, log: [],
  }
  resize(t, { adult: 2, elder: 0, kid: 0 }, ctx)
  t.log.push({ id: ctx.newId(), at, by: ctx.actor.name, role: ctx.actor.role, via: ctx.via, action: 'trip.create', summary, changes: [] })
  return t
}

export interface Call { name: string; input: unknown }
function resolve(call: Call, ctx: Ctx) {
  // AI 看不到只限人工的功能，所以回答和「沒有這個功能」一樣
  const a = Object.hasOwn(ACTIONS, call.name) ? ACTIONS[call.name] : undefined
  if (!a || (ctx.via === 'ai' && a.level === 'human')) throw new ActionError('unknown', '沒有這個功能')
  if (!a.roles.includes(ctx.actor.role)) throw new ActionError('forbidden', '你沒有這個權限')
  const parsed = a.input.safeParse(call.input ?? {})
  if (!parsed.success) throw new ActionError('invalid', `「${a.title}」的內容不對：${parsed.error.issues.map((i) => i.path.join('.') || i.code).join('、')}`)
  return { a, input: parsed.data }
}
function apply(trip: Trip, call: Call, ctx: Ctx): { trip: Trip; result: unknown } {
  const { a, input } = resolve(call, ctx)
  const draft = structuredClone(trip)
  const result = a.run(draft, input, ctx)
  if (a.level === 'read') return { trip, result }
  const r = range(draft)
  const last = draft.ranges.at(-1)
  if (call.name !== 'trip.undo' && r[1] && (!last || last.range[0] !== r[0] || last.range[1] !== r[1])) {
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
    id: ctx.newId(), at: ctx.now(), by: ctx.actor.name, role: ctx.actor.role, via: ctx.via, action: call.name, summary: String(result), changes,
    ...(call.name === 'trip.undo' ? { undoes: lastUndoable(trip)!.id } : {}),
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
