import { entryPlaces } from './entry'
import { placeOf } from './places'
import type { Call, StationId, Trip } from './types'

/** 每一格要填什麼。給人看的畫面和給 AI 看的規格是同一份。 */
export interface Field {
  id: string; station: StationId; name: string
  /** 為什麼要填、填來做什麼 */
  purpose: string
  /** 怎麼填才算好 */
  format: string
  /** 一定要附網址和查詢日期 */
  source: boolean
  /** ask：只有人知道或該由人選，AI 可以給選項；look：AI 可以自己查好 */
  who: 'ask' | 'look'
  /** 只能用這些功能填 */
  actions: string[]
  /** many：每個選項各自要不要；one：選一個 */
  pick: 'one' | 'many'
  /** 採用後，這一步就算好了 */
  settles?: StationId
  /** 這一格的內容有沒有填錯地方 */
  fits?: (c: Call) => boolean
}
export type FieldState = 'empty' | 'estimate' | 'draft' | 'notfound' | 'settled'

const input = (c: Call) => (c.input ?? {}) as Record<string, unknown>
const cost = (key: 'move' | 'stay', name: string, format: string): Field => ({
  id: key, station: 'book', name, purpose: '把估計換成真的查到的價格，預算才準', format, source: true, who: 'look', actions: ['cost.set'], pick: 'one',
  fits: (c) => input(c).key === key && input(c).status === 'checked',
})
/** 這趟旅行要填的格子；去哪些國家就多哪些。 */
export function fieldsOf(t: Trip): Field[] {
  return [
    { id: 'where', station: 'pick', name: '去哪裡', purpose: '後面每一格都跟著它走', format: '一到數個地方和各幾晚，照順序', source: false, who: 'ask', actions: ['place.choose', 'stops.set'], pick: 'one' },
    { id: 'people', station: 'pick', name: '誰去、幾天', purpose: '決定花費、走多快、要注意什麼', format: '大人、長輩、小孩各幾位，總共幾天', source: false, who: 'ask', actions: ['trip.setBasics'], pick: 'one' },
    { id: 'when', station: 'route', name: '哪天出發', purpose: '票價、天氣、公休都看日期', format: '一個日期；可以給兩三個，說明差別', source: false, who: 'ask', actions: ['trip.setStart'], pick: 'one' },
    ...entryPlaces(t).map((p): Field => ({
      id: `entry:${p}`, station: 'needs', name: `${placeOf(p).name}入境規定`, purpose: '漏了就進不去', format: '簽證、可停留多久、護照要剩多久效期、出發前要辦的事。只用官方網站，查不到的那一項留空白', source: true, who: 'look', actions: ['entry.set'], pick: 'one',
      fits: (c) => input(c).place === p,
    })),
    cost('move', '交通花費', `全部人來回和當地交通的總額（台幣，低到高），給兩三種走法比較`),
    cost('stay', '住宿花費', '全部晚數的總額（台幣，低到高），給兩三個地區或住宿比較，寫離車站多遠、適不適合小孩'),
    { id: 'spots', station: 'sights', name: '景點和餐廳', purpose: '排每天行程的材料', format: '每個選項放一個地方。至少一個下雨也能去；確認出發那幾天有開；寫大概花多少、待多久', source: true, who: 'look', actions: ['spot.add'], pick: 'many', settles: 'sights' },
    { id: 'plan', station: 'daily', name: '每天行程', purpose: '照著走就能出門', format: '天數要剛好。抵達日排鬆，四天左右休一天，同一天的地方要近；每件事有時間，重點要有備案', source: false, who: 'look', actions: ['plan.fill'], pick: 'one', settles: 'daily' },
  ]
}
/** 大概要幾個景點才排得滿。 */
export const spotGoal = (t: Trip) => Math.max(2, Math.ceil((t.days - 2) / 2) + 1)
function filled(t: Trip, id: string): boolean | 'estimate' {
  if (id === 'where') return t.stops.length > 0
  // 有人改過人數或天數才算；一開始的兩個大人五天只是預設
  if (id === 'people') return t.log.some((l) => l.action === 'trip.setBasics') || t.steps.needs.status === 'done' || !!t.from?.length
  if (id === 'when') return !!t.start
  if (id === 'move' || id === 'stay') { const s = t.costs[id]?.status; return s === 'estimate' ? 'estimate' : !!s }
  if (id === 'spots') return t.spots.length >= spotGoal(t)
  if (id === 'plan') return t.plan.length === t.days
  return !!t.entry[id.slice(6)]
}
export function stateOf(t: Trip, id: string): FieldState {
  const d = t.drafts.find((x) => x.field === id), f = filled(t, id)
  if (d) return d.options.length ? 'draft' : f === true ? 'settled' : 'notfound'
  return f === true ? 'settled' : f || 'empty'
}
/** 給人和 AI 看的一份清單：每一格要什麼、現在怎樣。 */
export const specOf = (t: Trip, missing = false) => fieldsOf(t).map(({ fits: _f, ...f }) => ({ ...f, state: stateOf(t, f.id), sources: t.sources[f.id] ?? [] })).filter((f) => !missing || f.state !== 'settled')
export type SpecRow = ReturnType<typeof specOf>[number]
