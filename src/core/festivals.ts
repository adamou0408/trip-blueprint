import { placeOf } from './places'
import { addDays } from './road'
import type { Trip } from './types'

export type Look = 'sakura' | 'lantern' | 'snow' | 'firework' | 'maple'
export interface Festival { id: string; name: string; place: string; /** 住在這些地方都算；第一個是節慶所在 */ near: string[]; look: Look; from: string; to: string; /** 日期已公布；否則是估計 */ fixed: boolean; days: number; /** 不是每天都有時，說清楚是哪幾天 */ when?: string; on?: string[]; wish: string; cheap: string }
/** 2027 年，查證日期 2027-01-01，來源在專案的季節與節慶月曆。出發前要重查。 */
export const FESTIVALS: Festival[] = [
  { id: 'pingxi', name: '平溪天燈', place: 'taiwan', near: ['平溪', '瑞芳', '台北'], look: 'lantern', from: '2027-02-20', to: '2027-02-27', fixed: true, days: 2, when: '只有 2/20 和 2/27', on: ['2027-02-20', '2027-02-27'], wish: '放天燈', cheap: '住瑞芳或台北，搭火車去' },
  { id: 'sakura', name: '京都櫻花', place: 'japan', near: ['京都', '大阪', '大津'], look: 'sakura', from: '2027-03-25', to: '2027-04-10', fixed: false, days: 6, wish: '賞櫻花', cheap: '住大阪或大津，搭電車去' },
  { id: 'penghu', name: '澎湖花火', place: 'taiwan', near: ['澎湖', '馬公'], look: 'firework', from: '2027-05-03', to: '2027-07-01', fixed: true, days: 3, when: '每週一、四，共 18 場', wish: '看海上煙火', cheap: '施放當晚住馬公，其他晚換便宜住處' },
  { id: 'nebuta', name: '青森睡魔祭', place: 'japan', near: ['青森', '弘前', '八戶'], look: 'lantern', from: '2027-08-02', to: '2027-08-07', fixed: true, days: 6, wish: '看睡魔花燈', cheap: '住弘前或八戶，搭火車去' },
  { id: 'momiji', name: '京都紅葉', place: 'japan', near: ['京都', '大阪', '大津'], look: 'maple', from: '2027-11-15', to: '2027-12-05', fixed: false, days: 6, wish: '賞紅葉', cheap: '住大阪或大津，搭電車去' },
  { id: 'xmas', name: '波札諾聖誕市集', place: 'italy', near: ['波札諾', '多洛米蒂'], look: 'snow', from: '2027-11-26', to: '2027-12-31', fixed: false, days: 9, wish: '逛聖誕市集', cheap: '住鄰近小鎮，搭火車進城' },
]
/** 旅行碰上哪個節慶：地點對、日期有重疊。還沒細分城市時只看國家。 */
export function festivalOf(t: Trip): Festival | null {
  if (!t.start) return null
  const end = addDays(t.start, t.days - 1)
  const here = (f: Festival) => t.stops.some((s) => s.place === f.place && (s.name === placeOf(f.place).name || f.near.some((n) => s.name.includes(n))))
  const hit = (f: Festival) => (f.on ? f.on.some((d) => d >= t.start && d <= end) : t.start <= f.to && end >= f.from)
  return FESTIVALS.find((f) => here(f) && hit(f)) ?? null
}
/** 先選地點的人，也看得到那裡有什麼節慶。 */
export const festivalsAt = (places: string[]) => FESTIVALS.filter((f) => places.includes(f.place))
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8)}`
/** 卡片上的三件事：國內或國外、哪裡、什麼時候。 */
export const festivalCard = (f: Festival) => ({ abroad: f.place !== 'taiwan', where: `${placeOf(f.place).name}・${f.near[0]}`, month: `${f.fixed ? '' : '約 '}${+f.from.slice(5, 7)} 月`, dates: `${f.fixed ? '' : '約 '}${md(f.from)}–${md(f.to)}` })
