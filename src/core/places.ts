import type { Wish } from './types'

export type Safety = 'home' | 'grey' | 'yellow' | 'orange'
export interface Place {
  id: string; name: string; scene: 'sea' | 'city' | 'temple' | 'canal' | 'peak' | 'palm'
  hours: [number, number] | null; entry: 'none' | 'easy' | 'apply'; entryNote: string
  ease: 1 | 2 | 3; easeNote: string; safety: Safety; safetyNote: string; season: string
  /** 至少要幾天才划算：判斷，不是查來的 */
  minDays: number
  /** 適合什麼：判斷，不是查來的 */
  best: Wish[]; also: Wish[]
  far: string
  /** 每人最低來回機票（台幣） */
  fare: number | null
  /** 每人每天當地花費（台幣，低到高），沒有資料就是 null */
  daily: [number, number] | null
}
/**
 * 這些都是「未確認」的草稿，出發前要回官方網站重查。
 * 警示、入境、飛行時間取自專案的各國注意事項調查；機票與每日花費取自流程模擬。
 */
export const PLACES_CHECKED_AT = '2027-01-01'
export const PLACES_BASIS = '最低機票乘 1 到 1.9 倍；每日花費乘 0.65 到 1.3 倍；小孩算 0.6 個大人。倍數是假設。'

const CAD = 23
const local = (cad: number): [number, number] => [cad * CAD * 0.65, cad * CAD * 1.3]
type Row = Omit<Place, 'season' | 'also' | 'far'> & Partial<Pick<Place, 'season' | 'also' | 'far'>>
const rows: Row[] = [
  { id: 'taiwan', name: '台灣', scene: 'sea', hours: null, entry: 'none', entryNote: '不用辦', ease: 3, easeNote: '語言通，連假要早訂', safety: 'home', safetyNote: '本國', season: '夏秋留意颱風', minDays: 1, best: ['sea', 'food'], also: ['city', 'nature', 'culture', 'spa', 'animal'], fare: 0, daily: [1400, 3500] },
  { id: 'japan', name: '日本', scene: 'temple', hours: [3, 4], entry: 'easy', entryNote: '免簽', ease: 3, easeNote: '鐵路密，標示清楚', safety: 'grey', safetyNote: '灰色', season: '春秋舒服，夏天熱', minDays: 5, best: ['city', 'food', 'culture', 'park', 'spa', 'snow'], also: ['nature', 'sea', 'animal'], fare: 14000, daily: local(145) },
  { id: 'korea', name: '韓國', scene: 'city', hours: [2.5, 2.5], entry: 'easy', entryNote: '免簽，填入境卡', ease: 3, easeNote: '首爾、釜山地鐵方便', safety: 'grey', safetyNote: '灰色', minDays: 4, best: ['city', 'food'], also: ['nature', 'culture', 'snow', 'park'], fare: 10100, daily: local(134) },
  { id: 'hongkong', name: '香港', scene: 'city', hours: [2, 2], entry: 'apply', entryNote: '先上網登記', ease: 3, easeNote: '語言通，範圍小', safety: 'orange', safetyNote: '橙色', minDays: 3, best: ['city', 'food'], also: ['park', 'sea'], fare: 7700, daily: null },
  { id: 'macau', name: '澳門', scene: 'city', hours: [2, 2], entry: 'easy', entryNote: '免簽', ease: 3, easeNote: '範圍小', safety: 'orange', safetyNote: '橙色', minDays: 3, best: ['city'], also: ['food', 'culture'], fare: null, daily: null },
  { id: 'thailand', name: '泰國', scene: 'palm', hours: [4, 4], entry: 'easy', entryNote: '免簽，填入境卡', ease: 2, easeNote: '市區方便，跨城要安排', safety: 'yellow', safetyNote: '黃色，部分地區橙色', minDays: 5, best: ['city', 'sea', 'food', 'spa'], also: ['culture', 'animal'], fare: 9700, daily: local(100) },
  { id: 'vietnam', name: '越南', scene: 'palm', hours: [3, 3.5], entry: 'apply', entryNote: '先辦電子簽證', ease: 2, easeNote: '多靠叫車或包車', safety: 'grey', safetyNote: '灰色', minDays: 5, best: ['sea', 'food'], also: ['city', 'nature', 'culture'], fare: 7500, daily: local(75) },
  { id: 'singapore', name: '新加坡', scene: 'city', hours: [4.5, 5], entry: 'easy', entryNote: '免簽，填入境卡', ease: 3, easeNote: '地鐵完善，中英文通', safety: 'grey', safetyNote: '灰色', minDays: 4, best: ['city', 'park', 'animal'], also: ['food'], fare: 10400, daily: local(194) },
  { id: 'malaysia', name: '馬來西亞', scene: 'palm', hours: [5, 5], entry: 'easy', entryNote: '免簽，填入境卡', ease: 2, easeNote: '跨城常要車', safety: 'grey', safetyNote: '灰色，沙巴東岸黃色', minDays: 5, best: ['sea'], also: ['city', 'food', 'animal'], fare: 11200, daily: local(103) },
  { id: 'italy', name: '義大利', scene: 'canal', hours: [14, 15], entry: 'easy', entryNote: '免簽，ETIAS 將上路', ease: 2, easeNote: '城市靠火車，山區要車', safety: 'grey', safetyNote: '灰色', season: '春秋，夏天熱又擠', minDays: 9, best: ['city', 'culture', 'food'], also: ['sea'], far: '石板路不好推車', fare: 24200, daily: local(227) },
  { id: 'dolomites', name: '多洛米蒂', scene: 'peak', hours: [15, 19], entry: 'easy', entryNote: '免簽，ETIAS 將上路', ease: 2, easeNote: '公車班次少，熱門點要預約', safety: 'grey', safetyNote: '灰色（義大利）', season: '夏天健行，冬天滑雪', minDays: 9, best: ['nature', 'snow'], far: '步道和海拔要挑過', fare: 24200, daily: local(227) },
  { id: 'switzerland', name: '瑞士', scene: 'peak', hours: [15, 19], entry: 'easy', entryNote: '免簽，ETIAS 將上路', ease: 3, easeNote: '大眾運輸好', safety: 'grey', safetyNote: '灰色', season: '夏天到初秋', minDays: 9, best: ['nature', 'snow'], far: '沒查到直飛', fare: 22500, daily: local(357) },
  { id: 'usa', name: '美國', scene: 'city', hours: [11, 12], entry: 'apply', entryNote: '先辦 ESTA', ease: 1, easeNote: '多數地方要開車', safety: 'grey', safetyNote: '灰色，夏威夷黃色', minDays: 9, best: ['city', 'park'], also: ['nature', 'sea', 'culture', 'animal'], far: '多數地方要開車', fare: 26700, daily: local(354) },
  { id: 'canada', name: '加拿大', scene: 'peak', hours: [11, 11], entry: 'apply', entryNote: '先辦 eTA', ease: 2, easeNote: '國家公園要開車', safety: 'grey', safetyNote: '灰色', minDays: 9, best: ['nature'], also: ['city', 'snow', 'animal'], far: '國家公園要開車', fare: 26500, daily: local(216) },
]
export const PLACES: Place[] = rows.map((r) => ({ season: '', also: [], far: '', ...r }))
/** 手上還沒有資料的國家：照樣排得進路線，但入境、警示、花費都說還沒有，不猜。 */
export const OTHER: Place = { id: 'other', name: '其他國家', scene: 'city', hours: null, entry: 'easy', entryNote: '還沒有資料', ease: 2, easeNote: '還沒有資料', safety: 'grey', safetyNote: '還沒有資料', season: '', minDays: 1, best: [], also: [], far: '', fare: null, daily: null }
export function placeOf(id: string): Place {
  if (id === OTHER.id) return OTHER
  const p = PLACES.find((x) => x.id === id)
  if (!p) throw new Error(`沒有「${id}」的資料`)
  return p
}
/** 從台北出發的直線距離（公里），取各地的主要機場城市。 */
export const AT: Record<string, [number, number]> = { taiwan: [25.03, 121.56], japan: [35.7, 139.7], korea: [37.5, 127], hongkong: [22.3, 114.2], macau: [22.2, 113.5], thailand: [13.7, 100.5], vietnam: [21, 105.8], singapore: [1.35, 103.8], malaysia: [3.1, 101.7], italy: [41.9, 12.5], dolomites: [46.5, 11.35], switzerland: [47.4, 8.5], usa: [34, -118.2], canada: [49.3, -123.1] }
export function kmOf(id: string): number | null {
  const b = AT[id]
  if (!b || id === 'taiwan') return null
  const r = Math.PI / 180, [a1, o1, a2, o2] = [25.03 * r, 121.56 * r, b[0] * r, b[1] * r]
  return Math.round(Math.acos(Math.sin(a1) * Math.sin(a2) + Math.cos(a1) * Math.cos(a2) * Math.cos(o1 - o2)) * 63.71) * 100
}
