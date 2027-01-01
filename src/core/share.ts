import { createTrip, oldWish, type Ctx } from './actions'
import { festivalOf } from './festivals'
import { monthOf } from './mood'
import { PRIVATE_LINE } from './eat'
import { range } from './status'
import { AGE_WORD } from './words'
import type { CostKey, Day, Decision, Range, Spot, Stop, Trip, Wish } from './types'

/** 分享版：只有這些欄位，其他一律不帶出去。 */
export interface Shared {
  v: 1; id: string; /** 虛構的範例，不是真的有人走過 */ example?: boolean; /** 再往前的來源，最早的在前 */ from: { id: string; name: string }[]; name: string; wishes: Wish[]; groups: string[]
  party: { adult: number; elder: number; kid: number }
  stops: Omit<Stop, 'id'>[]
  /** 幾月去的、碰上哪個節慶；哪一年哪一天不帶出去 */
  month?: number | null; fest?: string
  plan: (Omit<Day, 'id' | 'items'> & { items: Omit<Day['items'][number], 'id' | 'fixed'>[] })[]
  spots: Omit<Spot, 'id' | 'from'>[]
  why: Pick<Decision, 'station' | 'choice' | 'rejected' | 'reason'>[]
  /** 不想公開花費時是 null */
  cost: Range | null
}
/** 遮掉電話、信箱、網址、像訂位代號的字，旅伴的稱呼改成大人、長輩、小孩。 */
export function scrubber(t: Trip) {
  const names = t.members.filter((m) => m.name.length > 1 && !/^(大人|長輩|小孩) \d+$/.test(m.name)).sort((a, b) => b.name.length - a.name.length)
  return (s: string) => {
    let o = s.replace(/https?:\/\/\S+/gi, '（連結）').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '（信箱）').replace(/\+?\d[\d\s()-]{6,}\d/g, '（號碼）')
      .replace(/(?<![A-Za-z0-9])(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{5,12}(?![A-Za-z0-9])/g, '（代號）').replace(/(?<![A-Za-z0-9])[A-Z]{6}(?![A-Za-z0-9])/g, '（代號）')
    for (const m of names) o = o.replaceAll(m.name, AGE_WORD[m.age])
    return o
  }
}
/** 自己還沒填的，不用給別人看。 */
const BLANK = /還沒有景點$/
export function shareOf(t: Trip, cost: boolean): Shared {
  const s = scrubber(t)
  const money = (c: Partial<Record<CostKey, number>>) => (cost ? c : {})
  const party = { adult: 0, elder: 0, kid: 0 }
  for (const m of t.members) party[m.age]++
  const r = range(t), fest = festivalOf(t)
  // 備註是寫給自己人看的，不帶出去；範例的備註是虛構的
  const note = (x: string) => (t.example ? s(x) : '')
  return {
    v: 1, id: t.id, ...(t.example ? { example: true } : {}), from: (t.from ?? []).map((x) => ({ id: x.id, name: s(x.name) })), name: s(t.name), wishes: [...t.wishes], groups: [...t.groups], party,
    stops: t.stops.map((x) => ({ place: x.place, name: s(x.name), nights: x.nights })),
    month: monthOf(t), ...(fest ? { fest: fest.id } : {}),
    plan: t.plan.map((d) => ({ kind: d.kind, title: BLANK.test(d.title) ? '自由活動' : s(d.title), note: note(d.note), cost: money(d.cost), items: d.items.map((i) => ({ time: i.time, title: s(i.title), why: s(i.why), cost: money(i.cost), prep: i.prep.filter((x) => !PRIVATE_LINE.test(x)).map(s), onDay: i.onDay.filter((x) => !PRIVATE_LINE.test(x)).map(s), backup: s(i.backup) })) })),
    spots: t.spots.map((x) => ({ name: s(x.name), type: x.type, kind: x.kind, rain: x.rain, note: note(x.note) })),
    why: t.decisions.map((d) => ({ station: d.station, choice: s(d.choice), rejected: s(d.rejected), reason: s(d.reason) })),
    cost: cost && r[1] ? r : null,
  }
}
/** 複製成自己的：訂位、勾選、日期都不帶，全部從自己這邊重新確認。 */
export function copyShared(x: Shared, ctx: Ctx): Trip {
  const t = createTrip({ name: x.name.slice(0, 55) }, ctx, '從別人分享的行程開始')
  const id = ctx.newId
  t.days = Math.max(1, x.plan.length)
  t.wishes = x.wishes ?? oldWish(x)
  t.from = [...x.from, { id: x.id, name: x.name }].slice(-20)
  t.stops = x.stops.map((s) => ({ ...s, id: id() }))
  t.groups = [...x.groups]
  t.spots = x.spots.map((s) => ({ ...s, id: id() }))
  t.plan = x.plan.map((d) => ({ ...d, id: id(), items: d.items.map((i) => ({ ...i, id: id(), fixed: false })) }))
  return t
}
