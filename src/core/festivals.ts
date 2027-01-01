import { addDays } from './road'
import type { Trip } from './types'

export type Look = 'sakura' | 'lantern' | 'snow' | 'firework' | 'maple'
export interface Festival { id: string; name: string; place: string; look: Look; from: string; to: string; /** 日期已公布；否則是估計 */ fixed: boolean; days: number; wish: string; cheap: string }
/** 2027 年，查證日期 2027-01-01，來源在專案的季節與節慶月曆。出發前要重查。 */
export const FESTIVALS: Festival[] = [
  { id: 'pingxi', name: '平溪天燈', place: 'taiwan', look: 'lantern', from: '2027-02-20', to: '2027-02-27', fixed: true, days: 2, wish: '放天燈', cheap: '住瑞芳或台北，搭火車去' },
  { id: 'sakura', name: '京都櫻花', place: 'japan', look: 'sakura', from: '2027-03-25', to: '2027-04-10', fixed: false, days: 6, wish: '賞櫻花', cheap: '住大阪或大津，搭電車去' },
  { id: 'penghu', name: '澎湖花火', place: 'taiwan', look: 'firework', from: '2027-05-03', to: '2027-07-01', fixed: true, days: 3, wish: '看海上煙火', cheap: '施放當晚住馬公，其他晚換便宜住處' },
  { id: 'nebuta', name: '青森睡魔祭', place: 'japan', look: 'lantern', from: '2027-08-02', to: '2027-08-07', fixed: true, days: 6, wish: '看睡魔花燈', cheap: '住弘前或八戶，搭火車去' },
  { id: 'momiji', name: '京都紅葉', place: 'japan', look: 'maple', from: '2027-11-15', to: '2027-12-05', fixed: false, days: 6, wish: '賞紅葉', cheap: '住大阪或大津，搭電車去' },
  { id: 'xmas', name: '聖誕市集', place: 'dolomites', look: 'snow', from: '2027-11-26', to: '2027-12-31', fixed: false, days: 9, wish: '逛聖誕市集', cheap: '住鄰近小鎮，搭火車進城' },
]
/** 旅行碰上哪個節慶：地點對、日期有重疊。只影響外觀和提示。 */
export function festivalOf(t: Trip): Festival | null {
  if (!t.start) return null
  const end = addDays(t.start, t.days - 1)
  return FESTIVALS.find((f) => t.stops.some((s) => s.place === f.place) && t.start <= f.to && end >= f.from) ?? null
}
