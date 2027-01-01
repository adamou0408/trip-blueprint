import type { Day, DayKind, Item, Trip } from './types'

const item = (id: string, time: string, title: string, o: Partial<Item> = {}): Item =>
  ({ id, time, title, why: '', cost: {}, prep: [], onDay: [], backup: '', fixed: false, ...o })

/** 補齊缺少的天數：頭尾移動，重點和輕鬆交錯，四天一休。已經排好的不動。 */
export function scaffold(t: Trip, newId: () => string): Day[] {
  const abroad = t.stops.some((s) => s.place !== 'taiwan')
  const must = t.spots.filter((s) => s.kind === 'must' && !t.plan.some((d) => d.title.includes(s.name)))
  const rain = t.spots.find((s) => s.rain)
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
  const full = () => {
    const s = must.shift()
    return day('main', s?.name ?? '重點日', [
      item(newId(), '09:00', s?.name ?? '今天的重點', { prep: ['確認當天有開', '需要的話先訂票'], backup: rain && rain !== s ? rain.name : '' }),
      item(newId(), '12:00', '午餐'), item(newId(), '14:00', '休息'), tonight(),
    ])
  }
  const light = (kind: DayKind, title: string) => day(kind, title, [item(newId(), '10:00', title), item(newId(), '12:00', '午餐'), tonight()])

  const plan = [...t.plan]
  const closing = plan.length > 1 && plan.at(-1)!.kind === 'move' ? plan.pop()! : null
  if (!plan.length) plan.push(arrive())
  const middle = t.days - 1
  while (plan.length < middle) {
    const n = plan.length
    plan.push(n % 4 === 3 ? light('rest', '休息') : n % 2 ? full() : light('easy', '附近走走'))
  }
  if (t.days > 1) plan.push(closing ?? leave())
  return plan
}
