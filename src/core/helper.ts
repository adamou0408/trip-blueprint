import { demoOffers, isGround, slotsOf } from './book'
import { demoEats, mealField, mealsOf } from './eat'
import { HOME_PASSPORT, knownEntry } from './entry'
import { EXAMPLES } from './examples'
import { stopOn } from './legs'
import { placeOf } from './places'
import { scaffold } from './scaffold'
import { isSortField } from './sort'
import { specOf, spotGoal } from './spec'
import { MAX_DRAFTS } from './ids'
import type { Call, Source, Spot, Trip } from './types'

export interface DraftIn { field: string; title: string; why: string; options: { label: string; note: string; calls: Call[]; sources: Source[] }[] }
/**
 * 模擬的 AI：不連外，只用手上查好的資料和排程規則，把缺的格子先填成草稿。
 * 真的 AI 走同一個「填好草稿」功能，之後直接替換。手上沒有資料的就不填。
 */
export function fillDrafts(t: Trip): DraftIn[] {
  const todo = new Set(specOf(t, true).filter((f) => f.who === 'look' && f.state !== 'draft' && f.state !== 'notfound').map((f) => f.id)), out: DraftIn[] = []
  for (const id of todo) {
    if (!id.startsWith('entry:') || t.passport !== HOME_PASSPORT) continue
    const place = id.slice(6), k = knownEntry(place), title = `${placeOf(place).name}入境規定`
    out.push(k ? { field: id, title, why: '以台灣護照為準，出發前再點官網看一次', options: [{ label: k.rule.visa, note: '', calls: [{ name: 'entry.set', input: { place, ...k.rule } }], sources: k.sources }] }
      : { field: id, title, why: '沒找到官方網站寫的規定，不猜。請直接問航空公司或當地官方', options: [] })
  }
  // 景點只有範例裡走過的，不算查到，只拿來排初版；真的 AI 填這一格一定要附來源
  const have = new Set(t.spots.map((s) => s.name)), from = EXAMPLES.find((e) => near(t, e.stops))
  const picks = (from?.spots ?? []).flatMap((s) => { const near = townOf(t, from!, s.name); return near === null || have.has(s.name) ? [] : [{ ...s, near }] }).slice(0, Math.max(spotGoal(t) + 1, 4))
  if (todo.has('spots') && picks.length) out.push({
    field: 'spots', title: '可以去的地方', why: `從範例「${from!.name}」挑的，還沒查開放時間`,
    options: picks.map((s) => ({ label: s.name, note: s.rain ? '下雨也能去' : '', calls: [{ name: 'spot.add', input: { name: s.name, kind: 'must', rain: s.rain, near: s.near, note: '範例挑的，開放時間還沒查' } }], sources: [] })),
  })
  for (const s of slotsOf(t)) if (todo.has(`offer:${s.id}`) && !isGround(s)) out.push({
    field: `offer:${s.id}`, title: s.name, why: '示範的選項和價格，不是真的查到的',
    options: demoOffers(t, s).map((o) => ({ label: o.title, note: o.note ?? '', calls: [{ name: 'offer.add', input: o }], sources: [] })),
  })
  if (todo.has('plan') && !t.plan.length && t.days > 1) {
    const extra = todo.has('spots') ? picks.map((s, i): Spot => ({ id: `x${i}`, name: s.name, type: 'sight', kind: 'must', rain: s.rain, near: s.near, note: '' })) : []
    let n = 0
    const plan = scaffold({ ...t, spots: [...t.spots, ...extra] }, () => `d${n++}`)
    const easy = plan.filter((d) => d.kind === 'easy' || d.kind === 'rest').length
    out.push({
      field: 'plan', title: `${t.days} 天的行程`, why: `${['抵達那天排鬆', easy ? `中間有 ${easy} 天輕鬆或休半天` : '', plan.some((d) => d.title.includes('、')) ? '地方多，有幾天排兩個' : ''].filter(Boolean).join('，')}。還沒算車程和公休`,
      options: [{ label: '照這樣排', note: '', calls: [{ name: 'plan.fill', input: { days: plan.map((d) => ({ kind: d.kind, title: d.title, note: d.note, items: d.items.map(({ id: _i, fixed: _f, ...i }) => i) })) } }], sources: [] }],
    })
  }
  // 推薦哪一家不在這裡決定：照同行的人現算，見 eat.ts
  for (const m of mealsOf(t)) if (todo.has(mealField(m.item.id))) out.push({
    field: mealField(m.item.id), title: `第 ${m.n + 1} 天${m.name}`, why: '示範的店，不是真的查到的',
    options: demoEats(t, m).map((o) => ({ label: o.title.slice(0, 60), note: o.note ?? '', calls: [{ name: 'eat.add', input: o }], sources: [] })),
  })
  return out.slice(0, MAX_DRAFTS)
}
/** 範例要真的去同一個城市才算，不然去東京會拿到沖繩的景點。 */
function near(t: Trip, stops: [string, string, number][]) {
  return t.stops.some((s) => stops.some(([p, name]) => p === s.place && (p === 'taiwan' || p === 'dolomites' || name === s.name || s.name === placeOf(p).name)))
}
/** 截圖只在人的手機上，伺服器看不到，不要讓它交「查不到」。 */
export const onlyShot = (t: Trip, field: string) => field.startsWith('sort:') && !!t.hopes.find((h) => `sort:${h.id}` === field)?.shot
/** 每一餐在「每天行程」另外按，不和其他的混在一起查。 */
export const MEALS = 'meal:'
export const canLook = (t: Trip, only = '') => specOf(t, true).filter((f) => toLook(t, f, only))
export const toLook = (t: Trip, f: { id: string; who: string; state: string }, only = '') => !onlyShot(t, f.id) && f.who === 'look' && (f.state === 'empty' || f.state === 'estimate') && f.id.startsWith(MEALS) === (only === MEALS)
/** 範例裡那個景點在哪一站，換成這趟的站名；這趟沒有去那一站就是 null。 */
function townOf(t: Trip, e: (typeof EXAMPLES)[number], name: string): string | null {
  const n = e.days.findIndex((d) => d.title.includes(name) || d.items.some((i) => i.title.includes(name))), way = { stops: e.stops.map(([place, name, nights], i) => ({ id: `${i}`, place, name, nights })) }
  if (n < 0) return e.stops.length > 1 && t.stops.length > 1 ? null : t.stops[0]!.name
  const [place, town] = e.stops[stopOn(way, n)]!
  return t.stops.find((s) => s.place === place && (place === 'taiwan' || place === 'dolomites' || s.name === town || s.name === placeOf(place).name))?.name ?? null
}
/** 要真的 AI 才查得到的格子。怎麼移動已經先推薦了，不算缺。 */
export const needsReal = (t: Trip) => { const can = new Set(fillDrafts(t).map((d) => d.field)); return specOf(t, true).filter((f) => !isSortField(f.id) && f.who === 'look' && f.state !== 'draft' && f.state !== 'notfound' && !can.has(f.id) && f.id !== 'ride' && !slotsOf(t).some((s) => isGround(s) && f.id === `offer:${s.id}`)).map((f) => f.name) }
