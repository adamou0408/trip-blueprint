import { whereIs } from './cities'
import { kmApart, moveOn, spotStop, stopOn } from './legs'
import type { Day, DayKind, Item, Spot, Stop, Trip } from './types'

/** 沒有指定地方，不算一個景點。 */
export const VAGUE = '附近走走'
const item = (id: string, time: string, title: string, o: Partial<Item> = {}): Item =>
  ({ id, time, title, why: '', cost: {}, prep: [], onDay: [], backup: '', fixed: false, ...o })

/**
 * 補齊缺少的天數：先照每一站住幾晚切段，景點只排在人真的在那裡的日子，換站那天排移動。
 * 選好的景點先排完，剩下的才是輕鬆日，四天左右休半天。已經排好的不動；看不出在哪一站的不排，留給人決定。
 */
export function scaffold(t: Trip, newId: () => string): Day[] {
  const abroad = t.stops.some((s) => s.place !== 'taiwan')
  const must = t.spots.filter((s) => s.kind === 'must' && !t.plan.some((d) => d.title.includes(s.name) || d.items.some((i) => i.title.includes(s.name))))
  const queue = new Map<number, Spot[]>()
  for (const s of must) { const k = spotStop(t, s); if (k !== null) queue.set(k, [...(queue.get(k) ?? []), s]) }
  const rainAt = (k: number, not: Spot[]) => t.spots.find((s) => s.rain && !not.includes(s) && spotStop(t, s) === k)
  const tonight = () => item(newId(), '20:30', '今晚決定明天', { onDay: ['看明天天氣', '選方案', '備好早餐和衣服'] })
  const day = (kind: DayKind, title: string, items: Item[]): Day => ({ id: newId(), kind, title, note: '', cost: {}, items })
  const arrive = () => day('move', `到${t.stops[0]?.name ?? '目的地'}`, [
    item(newId(), '08:30', abroad ? '去機場' : '出發', { prep: ['車票或機票日期、姓名都對', '查好怎麼去車站或機場'], onDay: ['證件', '藥', '手機充電'], backup: '直接叫車' }),
    ...(abroad ? [item(newId(), '14:00', '入境、領行李', { prep: ['入境資料照官網填好'], onDay: ['一個人拿全部護照', '出關前數行李'], backup: '行李沒到先去櫃台登記' })] : []),
    item(newId(), '15:30', '搭車到住處', { prep: ['存好路線圖', '住址存成當地文字'], onDay: ['買票', '記下末班車'], backup: '改搭計程車' }),
    item(newId(), '17:00', '入住', { prep: ['告訴住宿抵達時間'], onDay: ['核對房型和金額'] }),
    item(newId(), '18:30', '附近吃晚餐', { prep: ['選好兩家有座位的店'], backup: '外帶回房間' }),
    tonight(),
  ])
  const leave = () => day('move', '回家', [
    item(newId(), '08:30', '早餐、退房', { onDay: ['檢查插座和浴室', '數行李'] }),
    item(newId(), '11:00', abroad ? '去機場' : '搭車回家', { prep: ['查好最晚出發時間'], onDay: ['提早到'], backup: '改搭計程車' }),
  ])
  const sight = (s: Spot, time: string, backup = '') => item(newId(), time, s.name, { prep: ['確認當天有開', '需要的話先訂票'], backup })
  /** 換到下一站：上午移動，整天排不完的才在下午排一個。 */
  const change = (a: Stop, b: Stop, s?: Spot) => {
    const to = b.name, km = Math.round(kmApart(whereIs(a), whereIs(b)) / 10) * 10
    // 遠的不猜要坐多久，也不排別的事
    if (km > 150 || !s) return { ...day('move', `到${to}`, [
      item(newId(), '09:00', '早餐、退房', { onDay: ['檢查插座和浴室', '數行李'] }),
      item(newId(), '10:00', `前往${to}`, { prep: ['查好怎麼去、要多久，再改這天的時間', '先訂票'], onDay: ['提早到車站或機場'], backup: '查好下一班' }), tonight(),
    ]), note: `${km > 150 ? `直線就有 ${km.toLocaleString('en-US')} 公里，` : ''}要多久還沒查，先不排到了以後的事` }
    return { ...day('move', `到${to}`, [
    item(newId(), '09:00', '早餐、退房', { onDay: ['檢查插座和浴室', '數行李'] }),
    item(newId(), '10:00', `搭車到${to}`, { prep: ['查好班次和要多久', '需要的話先訂票'], onDay: ['提早到車站', '行李放好再坐下'], backup: '查好下一班' }),
    item(newId(), '13:00', '午餐'), item(newId(), '14:30', '入住或寄放行李', { prep: ['告訴住宿抵達時間'] }),
    s ? sight(s, '15:30') : item(newId(), '16:00', '附近走走'), item(newId(), '18:30', '附近吃晚餐'), tonight(),
  ]), note: '車程還沒查，先抓一個上午' }
  }
  const full = (k: number, s: [Spot, ...Spot[]]) => day('main', s.map((x) => x.name).join('、'), [
    sight(s[0], '09:00', s[0].rain ? '' : rainAt(k, s)?.name ?? ''),
    item(newId(), '12:00', '午餐'), item(newId(), '14:00', '休息'), ...(s[1] ? [sight(s[1], '15:30')] : []), tonight(),
  ])
  /** 沒有景點資料就照實說，不假裝有重點。 */
  const blank = (k: number) => day('easy', `${t.stops[k]?.name ?? '這一站'}還沒有景點`, [item(newId(), '10:00', VAGUE), item(newId(), '12:00', '午餐'), tonight()])
  const light = () => day('easy', '附近走走', [item(newId(), '10:00', '附近走走'), item(newId(), '12:00', '午餐'), tonight()])
  const rest = () => day('rest', '休息半天', [item(newId(), '10:00', '睡晚一點'), item(newId(), '12:00', '午餐'), item(newId(), '15:00', '附近走走'), tonight()])

  const plan = [...t.plan]
  const closing = plan.length > 1 && plan.at(-1)!.kind === 'move' ? plan.pop()! : null
  if (!plan.length) plan.push(arrive())
  const middle = t.days - 1, todo = Array.from({ length: Math.max(0, middle - plan.length) }, (_, i) => plan.length + i), whole = todo.filter((n) => !moveOn(t, n))
  // 每一站先看有幾個整天、幾個景點，再決定哪幾天排重點、要不要一天兩個
  const kinds = new Map<number, DayKind>()
  for (const k of new Set(whole.map((n) => stopOn(t, n)))) {
    const free = whole.filter((n) => stopOn(t, n) === k), want = Math.min(free.length, queue.get(k)?.length ?? 0)
    for (const n of free) kinds.set(n, n % 4 === 3 ? 'rest' : n % 2 ? 'main' : 'easy')
    for (const kind of ['easy', 'rest'] as const) for (const n of free) if (free.filter((x) => kinds.get(x) === 'main').length < want && kinds.get(n) === kind) kinds.set(n, 'main')
  }
  for (const n of todo) {
    const k = stopOn(t, n), q = queue.get(k) ?? [], go = moveOn(t, n), left = todo.filter((x) => x >= n && kinds.get(x) === 'main' && stopOn(t, x) === k).length
    if (go) plan.push(change(go.from, go.to, q.length > left * 2 ? q.shift() : undefined))
    else if (kinds.get(n) === 'main') { const [a, ...b] = q.splice(0, q.length > left ? 2 : 1); plan.push(a ? full(k, [a, ...b]) : blank(k)) }
    else plan.push(kinds.get(n) === 'rest' ? rest() : light())
  }
  if (t.days > 1) plan.push(closing ?? leave())
  return plan
}
