import { estimate, kidShareOf, perHead, sum, type Parts } from './estimate'
import { placeOf } from './places'
import { addDays } from './road'
import type { CostKey, Member, Range, Trip } from './types'

export type Look = 'sakura' | 'lantern' | 'hanging' | 'float' | 'snow' | 'market' | 'firework' | 'maple' | 'gold' | 'water' | 'balloon' | 'confetti'
export interface Festival { id: string; name: string; place: string; /** 住在這些地方都算；第一個是節慶所在 */ near: string[]; look: Look; from: string; to: string; /** 日期已公布；否則是估計 */ fixed: boolean; days: number; /** 不是每天都有時，說清楚是哪幾天 */ when?: string; on?: string[]; wish: string; /** 特別在哪 */ see: string; cheap: string; /** 日期來源 */ src: string }
/** 2027 年，查證日期 2027-01-01，來源在專案的季節與節慶月曆。出發前要重查。 */
export const FESTIVALS: Festival[] = [
  { id: 'pingxi', name: '平溪天燈', place: 'taiwan', near: ['平溪', '瑞芳', '台北'], look: 'lantern', from: '2027-02-20', to: '2027-02-27', fixed: true, days: 2, when: '只有 2/20 和 2/27', on: ['2027-02-20', '2027-02-27'], wish: '放天燈', see: '一起放天燈', cheap: '住瑞芳或台北，搭火車去', src: 'https://dannypingu.com/2026/11/27/pingxi-sky-lantern-festival/' },
  { id: 'sakura', name: '京都櫻花', place: 'japan', near: ['京都', '大阪', '大津'], look: 'sakura', from: '2027-03-25', to: '2027-04-10', fixed: false, days: 6, wish: '賞櫻花', see: '城裡、河邊、寺院賞櫻', cheap: '住大阪或大津，搭電車去', src: 'https://www.data.jma.go.jp/sakura/data/sakura_mankai.html' },
  { id: 'penghu', name: '澎湖花火', place: 'taiwan', near: ['澎湖', '馬公'], look: 'firework', from: '2027-05-03', to: '2027-07-01', fixed: true, days: 3, when: '每週一、四，共 18 場', wish: '看海上煙火', see: '海上煙火和無人機', cheap: '施放當晚住馬公，其他晚換便宜住處', src: 'https://travel.ettoday.net/article/3294005.htm' },
  { id: 'nebuta', name: '青森睡魔祭', place: 'japan', near: ['青森', '弘前', '八戶'], look: 'float', from: '2027-08-02', to: '2027-08-07', fixed: true, days: 6, wish: '看睡魔花燈', see: '發光的巨型武士燈籠', cheap: '住弘前或八戶，搭火車去', src: 'https://japanesefestival.net/nagoya/japan-festival-calendar/' },
  { id: 'momiji', name: '京都紅葉', place: 'japan', near: ['京都', '大阪', '大津'], look: 'maple', from: '2027-11-15', to: '2027-12-05', fixed: false, days: 6, wish: '賞紅葉', see: '寺院夜間點燈', cheap: '住大阪或大津，搭電車去', src: 'https://hotelbank.jp/seasonal-events/kyoto-winter-adr-trough-by-ward-occupancy-bottom-january-march-rebound-lunar-new-year-2027/' },
  { id: 'xmas', name: '波札諾聖誕市集', place: 'italy', near: ['波札諾', '多洛米蒂'], look: 'market', from: '2027-11-26', to: '2027-12-31', fixed: false, days: 9, wish: '逛聖誕市集', see: '雪山腳下的木屋市集', cheap: '住鄰近小鎮，搭火車進城', src: 'https://www.suedtirol.info/en/en/experiences-and-events/events-south-tyrol/pdp-event.EE84697F880644F5B85FC1976A6EDFB8.christmas-market-of-bolzano--27.bolzano-bozen' },
  { id: 'thaipusam', name: '大寶森節', place: 'malaysia', near: ['吉隆坡'], look: 'confetti', from: '2027-01-22', to: '2027-01-22', fixed: true, days: 5, when: '1/22', wish: '看黑風洞遊行', see: '黑風洞的信徒遊行', cheap: '住吉隆坡市區，搭電車前往', src: 'https://publicholidays.com.my/?p=977' },
  { id: 'carnevale', name: '威尼斯嘉年華', place: 'italy', near: ['威尼斯', '梅斯特雷'], look: 'confetti', from: '2027-01-23', to: '2027-02-09', fixed: true, days: 9, when: '1/23–2/9', wish: '看面具和華服', see: '面具、華服、水上遊行', cheap: '住梅斯特雷，火車約 10 分鐘', src: 'https://pixidia.com/en/carnival-venice-2027-programme/' },
  { id: 'sapporo', name: '札幌雪祭', place: 'japan', near: ['札幌', '小樽', '千歲'], look: 'snow', from: '2027-02-04', to: '2027-02-11', fixed: true, days: 5, when: '2/4–2/11', wish: '看大型雪雕', see: '大型雪雕和夜間點燈', cheap: '比較小樽、千歲的住宿，搭火車進城', src: 'https://japanesefestival.net/nagoya/japan-festival-calendar/' },
  { id: 'tet', name: '越南春節', place: 'vietnam', near: ['河內', '胡志明市'], look: 'hanging', from: '2027-02-04', to: '2027-02-10', fixed: true, days: 5, when: '2/6 初一', wish: '逛花市過年', see: '花市和家庭團聚氣氛', cheap: '2/5–2/7 很多小店休息，想吃喝玩樂就避開', src: 'https://pixidia.com/en/tet-2027-vietnam-dates-closures-transport/' },
  { id: 'fasnacht', name: '巴塞爾狂歡節', place: 'switzerland', near: ['巴塞爾'], look: 'hanging', from: '2027-02-15', to: '2027-02-17', fixed: true, days: 9, when: '2/15–2/17', wish: '看清晨燈籠遊行', see: '清晨 4 點全城熄燈的燈籠遊行', cheap: '第一天要凌晨到場，只住一晚市區，其他晚住外圍', src: 'https://www.basel.com/de/basler-fasnacht/Daten-Programm-Basler-Fasnacht' },
  { id: 'lanternfest', name: '台灣燈會', place: 'taiwan', near: ['苗栗', '新竹', '台中'], look: 'hanging', from: '2027-02-20', to: '2027-03-07', fixed: true, days: 2, when: '2/20–3/7，地點每年換', wish: '看主燈秀', see: '主燈秀和大型燈區', cheap: '住新竹或台中，搭高鐵到苗栗站', src: 'https://www.taiwan.net.tw/m1.aspx?sNo=0044672' },
  { id: 'jinhae', name: '鎮海櫻花節', place: 'korea', near: ['鎮海', '昌原', '釜山'], look: 'sakura', from: '2027-03-27', to: '2027-04-05', fixed: false, days: 5, when: '2026 年是 3/27–4/5，2027 未公布', wish: '看櫻花隧道', see: '鐵道和溪邊的櫻花隧道', cheap: '住釜山或昌原，早上 8 點前出發', src: 'https://clevertourists.com/resources/jinhae-cherry-blossom-festival-2027-korea-dates' },
  { id: 'vancouver', name: '溫哥華櫻花', place: 'canada', near: ['溫哥華'], look: 'sakura', from: '2027-03-28', to: '2027-04-12', fixed: false, days: 9, when: '約 3/28–4/12', wish: '看整條街的櫻花', see: '住宅區整條街的櫻花', cheap: '住捷運沿線，不住市中心', src: 'https://fanvancouver.com/vancouver/news/vancouver-2027-complete-events-festivals-and-holidays-calendar/' },
  { id: 'mazu', name: '媽祖遶境', place: 'taiwan', near: ['台中', '彰化'], look: 'firework', from: '2027-03-20', to: '2027-05-10', fixed: false, days: 2, when: '約國曆三月到五月，日期待各宮廟公布', wish: '跟著媽祖走一段', see: '跟著走一段，吃沿路的點心', cheap: '只走一天，住有火車站的鄰近城市', src: 'https://whentogoseason.com/taiwan/festivals/' },
  { id: 'songkran', name: '潑水節', place: 'thailand', near: ['清邁', '曼谷'], look: 'water', from: '2027-04-13', to: '2027-04-15', fixed: true, days: 5, when: '4/13–4/15', wish: '潑水', see: '全城潑水，清邁和曼谷最熱鬧', cheap: '熱區飯店約貴 20%；節前三天機票最多貴 50%，提早飛', src: 'https://www.thailandhighlights.com/thailand/songkran-festival' },
  { id: 'yeondeung', name: '首爾燃燈會', place: 'korea', near: ['首爾'], look: 'hanging', from: '2027-05-08', to: '2027-05-09', fixed: true, days: 4, when: '5/8 遊行', wish: '參加蓮花燈遊行', see: '遊客可以參加的蓮花燈遊行', cheap: '住地鐵沿線，不住鐘路', src: 'https://www.when-to-wander.com/destinations/seoul/events/lotus-lantern-festival/' },
  { id: 'cheungchau', name: '長洲太平清醮', place: 'hongkong', near: ['長洲'], look: 'confetti', from: '2027-05-11', to: '2027-05-14', fixed: false, days: 3, when: '佛誕是 5/13，活動日期待公布', wish: '看搶包山', see: '飄色巡遊、搶包山、平安包', cheap: '住港島或九龍，搭船去；夜場先查加班船', src: 'https://hkholidays.hk/hong-kong-public-holidays-2027/' },
  { id: 'canadaday', name: '加拿大國慶', place: 'canada', near: ['溫哥華'], look: 'firework', from: '2027-07-01', to: '2027-07-01', fixed: true, days: 9, when: '7/1', wish: '過加拿大國慶', see: '海濱的免費活動', cheap: '住捷運沿線，不住市中心', src: 'https://fanvancouver.com/vancouver/news/vancouver-2027-complete-events-festivals-and-holidays-calendar/' },
  { id: 'balloon', name: '台東熱氣球', place: 'taiwan', near: ['台東', '鹿野'], look: 'balloon', from: '2027-07-04', to: '2027-08-20', fixed: false, days: 3, when: '2026 年是 7/4–8/20，2027 待官方確認', wish: '看熱氣球升空', see: '清晨升空和夜間光雕', cheap: '住台東市區，搭接駁車；選平日', src: 'https://whentogoseason.com/taiwan/festivals/' },
  { id: 'gion', name: '京都祇園祭', place: 'japan', near: ['京都', '大阪', '大津'], look: 'hanging', from: '2027-07-14', to: '2027-07-24', fixed: true, days: 6, when: '山鉾遊行 7/17、7/24', on: ['2027-07-17', '2027-07-24'], wish: '看山鉾花車', see: '夜市和巨大花車', cheap: '後半場 7/24 可一起比價；住大阪或大津', src: 'https://japanesefestival.net/nagoya/japan-festival-calendar/' },
  { id: 'ndp', name: '新加坡國慶', place: 'singapore', near: ['新加坡'], look: 'firework', from: '2027-08-09', to: '2027-08-09', fixed: true, days: 4, when: '8/9', wish: '看國慶煙火', see: '煙火和飛行表演', cheap: '住地鐵沿線，不住濱海灣', src: 'https://www.mom.gov.sg/newsroom/press-releases/2026/0618-public-holidays-for-2027' },
  { id: 'newengland', name: '新英格蘭楓紅', place: 'usa', near: ['波士頓'], look: 'maple', from: '2027-09-25', to: '2027-10-25', fixed: false, days: 10, when: '九月底到十月下旬，由北往南', wish: '開車看楓紅', see: '公路、湖邊和小鎮的紅葉', cheap: '選平日，住離熱門小鎮一段車程的地方', src: 'https://www.smartertravel.com/when-leaf-peeping-peaks-in-every-us-region/' },
  { id: 'larchdolo', name: '多洛米蒂金色落葉松', place: 'dolomites', near: ['多洛米蒂'], look: 'gold', from: '2027-10-23', to: '2027-11-02', fixed: false, days: 9, when: '2026 年預測 10/23–11/2', wish: '看金色森林', see: '金色森林配雪山', cheap: '此時多數纜車已停，住山谷小鎮，改走低處步道', src: 'https://peakvisor.com/en/news/golden-larch-season-2026-alps.html' },
  { id: 'larchengadin', name: '恩加丁金色落葉松', place: 'switzerland', near: ['恩加丁', '聖莫里茲'], look: 'gold', from: '2027-10-23', to: '2027-10-31', fixed: false, days: 9, when: '2026 年預測高峰約 10/27', wish: '看湖邊的金色森林', see: '湖邊的金色森林', cheap: '和多洛米蒂排同一趟，分攤機票', src: 'https://peakvisor.com/en/news/golden-larch-season-2026-alps.html' },
  { id: 'deepavali', name: '屠妖節燈飾', place: 'singapore', near: ['新加坡'], look: 'hanging', from: '2027-10-28', to: '2027-10-28', fixed: true, days: 4, when: '10/28', wish: '看小印度燈飾', see: '小印度的燈飾', cheap: '住地鐵沿線即可', src: 'https://www.mom.gov.sg/newsroom/press-releases/2026/0618-public-holidays-for-2027' },
  { id: 'yipeng', name: '清邁水燈節', place: 'thailand', near: ['清邁'], look: 'lantern', from: '2027-11-13', to: '2027-11-14', fixed: false, days: 5, when: '約 11/13，依農曆，待主辦確認', wish: '放水燈', see: '清邁放水燈，合法場地放天燈', cheap: '住古城外；11/12 前抵達、11/15 後離開', src: 'https://tourismthailand.com/things-to-do/loy-krathong-yi-peng/' },
  { id: 'macaugp', name: '格蘭披治賽車', place: 'macau', near: ['澳門'], look: 'confetti', from: '2027-11-18', to: '2027-11-21', fixed: false, days: 3, when: '預計 11/18–11/21，未確認', wish: '看街道賽車', see: '市區街道賽車', cheap: '住氹仔，離賽道較遠，搭公車或輕軌', src: 'https://www.polepositiontravel.com/road/macau/2027/information' },
  { id: 'hoian', name: '會安燈籠夜', place: 'vietnam', near: ['會安', '峴港'], look: 'hanging', from: '2027-01-21', to: '2027-12-11', fixed: true, days: 5, when: '每月農曆十四，2027 年有 12 晚', on: ['2027-01-21', '2027-02-19', '2027-03-21', '2027-04-20', '2027-05-19', '2027-06-18', '2027-07-17', '2027-08-15', '2027-09-14', '2027-10-13', '2027-11-11', '2027-12-11'], wish: '看滿城燈籠', see: '古城熄電燈、點燈籠', cheap: '住峴港，車程約 40–50 分鐘', src: 'https://junglebosstours.com/explorer/tourism-blog/hoi-an-lantern-festival' },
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

/** 住宿貴多少：只寫查得到的。 */
const PRICE: Record<string, string> = {
  sakura: '京都飯店四月平均一晚 31,296 日圓，二月是 17,678', momiji: '京都飯店十一月平均一晚 29,085 日圓，二月是 17,678',
  carnevale: '本島一晚 150–300 歐元，梅斯特雷 80–100（2026 粗估）', songkran: '熱區飯店約貴 20%，節前三天機票最多貴 50%',
}
/** 台灣連假，這幾天機票和車票難買。 */
const BREAK = [['春節連假', '2027-02-04', '2027-02-10'], ['清明連假', '2027-04-03', '2027-04-06']] as const
export interface FestivalInfo {
  range: Range | null; parts: Parts | null; adult: Range | null; kid: Range | null
  price: string; /** 一定要注意的，最重要的在前 */ watch: string[]; /** 同一個地方的其他節慶 */ more: Festival[]
}
/** 要不要為了它出發：錢、怎麼去、要注意什麼。沒有資料就留空，不猜。 */
export function festivalInfo(f: Festival, members: Member[]): FestivalInfo {
  const p = placeOf(f.place), parts = estimate([{ place: f.place, days: f.days }], members)
  const range = parts && sum(Object.values(parts))
  const each = (Object.entries(parts ?? {}) as [CostKey, Range][]).map(([k, r]) => perHead(r, members, kidShareOf(k, {}, f.place !== 'taiwan')))
  const clash = BREAK.filter(([, a, b]) => f.from <= b && f.to >= a).map(([n]) => `碰上${n}，票要早訂`)
  return {
    range, parts, adult: range && sum(each.map((x) => x.adult)), kid: range && each[0]?.kid ? sum(each.map((x) => x.kid!)) : null, price: PRICE[f.id] ?? '',
    watch: [...(p.safety === 'orange' || p.safety === 'yellow' ? [`旅遊警示${p.safetyNote}`] : []), ...(f.fixed ? [] : ['日期還沒公布，先不要訂不能退的']), ...clash, ...(p.entry === 'apply' ? [p.entryNote] : []), ...(p.ease < 3 ? [p.easeNote] : [])],
    more: FESTIVALS.filter((x) => x.place === f.place && x !== f).sort((a, b) => a.from.localeCompare(b.from)),
  }
}
/** 依月份看；沒選月份就從今天往後排。 */
export function festivalsIn(month: number | null, today: string): Festival[] {
  const m = (d: string) => +d.slice(5, 7)
  const on = (f: Festival) => (f.on ? f.on.some((d) => m(d) === month) : m(f.from) <= month! && m(f.to) >= month!)
  return FESTIVALS.filter((f) => (month ? on(f) : f.to >= today)).sort((a, b) => a.from.localeCompare(b.from))
}
