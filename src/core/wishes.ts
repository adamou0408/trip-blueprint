import type { Place } from './places'
import { WISH_WORD } from './words'
import type { Trip, Wish } from './types'

/** 有就是有、沒有就是沒有的事，逐一查過（2027-01-01）。沒有來源的是地理常識；沒列在這裡的用 places.ts 的判斷。 */
export interface Fact { /** yes 有；weak 有一點；no 沒有 */ has: 'yes' | 'weak' | 'no'; text: string; /** 只有這幾個月才有 */ months?: number[]; src?: string }
const NO_SNOW: Fact = { has: 'no', text: '沒有雪季，不能滑雪' }, WINTER = [12, 1, 2, 3]
export const FACTS: Partial<Record<Wish, Record<string, Fact>>> = {
  snow: {
    taiwan: { has: 'weak', text: '一到三月高山偶爾下雪，要碰運氣，沒查到滑雪場', months: [1, 2, 3], src: 'https://smiletaiwan.cw.com.tw/index.php/article/7861' },
    japan: { has: 'yes', text: '十二月到四月能滑雪', months: [12, 1, 2, 3, 4], src: 'https://www.japan.travel/en/guide/skiing/' },
    korea: { has: 'yes', text: '十二月到二月能滑雪', months: [12, 1, 2], src: 'https://english.visitkorea.or.kr/svc/contents/contentsView.do?vcontsId=251052' },
    italy: { has: 'yes', text: '北部山區十二月到三月能滑雪', months: WINTER, src: 'https://www.dolomiti.it/en/dolomites/news/dolomiti-superski-winter-ski-season' },
    dolomites: { has: 'yes', text: '十二月到三月能滑雪', months: WINTER, src: 'https://www.dolomiti.it/en/dolomites/news/dolomiti-superski-winter-ski-season' },
    switzerland: { has: 'yes', text: '十二月到三月能滑雪', months: WINTER, src: 'https://ricksteves.com/europe/switzerland/best-time-to-go-to-switzerland' },
    usa: { has: 'yes', text: '科羅拉多十一月到四月能滑雪', months: [11, 12, 1, 2, 3, 4], src: 'https://www.visittheusa.com/trip/amazing-colorado-adventures-in-mountain-ski-resort-towns/' },
    canada: { has: 'yes', text: '班夫十一月到五月能滑雪', months: [11, 12, 1, 2, 3, 4, 5], src: 'https://www.banfflakelouise.com/media/winter' },
    hongkong: NO_SNOW, macau: NO_SNOW, thailand: NO_SNOW, vietnam: NO_SNOW, singapore: NO_SNOW, malaysia: NO_SNOW,
  },
  spa: {
    taiwan: { has: 'yes', text: '各地都有溫泉區', src: 'https://www.taiwan.net.tw/m1.aspx?sNo=0001035' },
    japan: { has: 'yes', text: '各地都有溫泉鄉', src: 'https://www.japan.travel/en/my/story/onsen-in-japan-etiquette-guide/' },
    korea: { has: 'yes', text: '牙山等溫泉區', src: 'https://www.koreatimes.co.kr/amp/lifestyle/travel-food/20260215/beyond-japans-onsen-discovering-asan-koreas-historic-hot-spring-capital' },
    thailand: { has: 'yes', text: '拉廊等地有溫泉', src: 'https://thailand.go.th/event-detail/009_037' },
    vietnam: { has: 'yes', text: '芽莊泥漿溫泉', src: 'https://www.vietnam.travel/things-to-do/best-mud-bath-nha-trang' },
    malaysia: { has: 'yes', text: '沙巴波令等溫泉', src: 'https://www.thestar.com.my/lifestyle/travel/2022/10/13/7-hot-springs-in-malaysia-to-soak-yourselves-in' },
    singapore: { has: 'weak', text: '只有一個泡腳的溫泉公園', src: 'https://www.nparks.gov.sg/visit/parks/park-detail/sembawang-hot-spring-park' },
    italy: { has: 'yes', text: '托斯卡納等地有溫泉', src: 'https://www.italia.it/en/italy/things-to-do/best-spas-in-italy-during-winter' },
    dolomites: { has: 'yes', text: '附近的梅拉諾有溫泉', src: 'https://www.italia.it/en/italy/things-to-do/best-spas-in-italy-during-winter' },
    switzerland: { has: 'yes', text: '洛伊克巴德等溫泉鎮', src: 'https://www.myswitzerland.com/en-ae/destinations/leukerbad/' },
    usa: { has: 'yes', text: '科羅拉多等地有溫泉', src: 'https://www.visittheusa.com/trip/amazing-colorado-adventures-in-mountain-ski-resort-towns/' },
    canada: { has: 'yes', text: '班夫有溫泉', src: 'https://www.banfflakelouise.com/media/winter' },
    hongkong: { has: 'no', text: '沒查到溫泉' }, macau: { has: 'no', text: '沒查到溫泉' },
  },
  sea: { switzerland: { has: 'no', text: '內陸，沒有海' }, dolomites: { has: 'no', text: '山區，沒有海' } },
  park: {
    italy: { has: 'yes', text: '加達湖邊有加達雲霄樂園', src: 'https://amusementtoday.com/2026/04/gardaland-resort-the-2026-season-kicks-off-with-global-trends-in-fun/' },
    vietnam: { has: 'yes', text: '富國島有大型樂園', src: 'https://vinwonders.com/en/wonderpedia/news/vinwonders-attractions/' },
  },
}
/** 幾月去：出發日優先，還沒定日期就看大概想幾月去。 */
export const monthOf = (t: Pick<Trip, 'start' | 'month'>) => (t.start ? +t.start.slice(5, 7) : t.month)
/** 會因為月份而不同的願望。 */
export const seasonal = (wishes: Wish[]) => wishes.filter((w) => Object.values(FACTS[w] ?? {}).some((f) => f.months))
export interface WishFit { wish: Wish; /** full 算符合 */ ok: boolean; none: boolean; text: string; src?: string }
export function wishFit(p: Place, w: Wish, month: number | null): WishFit {
  const f = FACTS[w]?.[p.id], word = WISH_WORD[w]
  if (!f) { const ok = p.best.includes(w) || p.also.includes(w); return { wish: w, ok, none: false, text: ok ? word : `${word}不是強項` } }
  const off = f.has !== 'no' && !!f.months && month !== null && !f.months.includes(month)
  return { wish: w, ok: f.has === 'yes' && !off, none: f.has === 'no' || off, text: off ? `${month} 月不行，${f.text}` : f.text, ...(f.src ? { src: f.src } : {}) }
}
