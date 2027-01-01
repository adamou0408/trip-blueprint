import facts from '../data/facts.json'
import { CITIES, findCity, isWholeCountry, whereIs } from './cities'
import { kmApart, stopOn } from './legs'
import { addDays } from './road'
import type { Stop, Trip } from './types'

/** 氣象資料從哪裡來：挪威氣象局，全球都有，免費、免金鑰、可以商用，要註明出處。 */
export const WEATHER_BY = { name: 'MET Norway', url: 'https://api.met.no/', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' }
/** 預報大約看得到幾天後 */
export const AHEAD = 9

/** 一段預報：從 t 開始的 h 個小時。時間是 UTC。 */
export interface Hour { t: string; h: number; temp: number; mm: number; code: string }
export type Sky = 'sun' | 'cloud' | 'rain' | 'snow' | 'storm'
export interface DaySky { date: string; sky: Sky; low: number; high: number; /** 白天會下雨或下雪的時間，當地時間 */ wet: { from: string; to: string } | null }
export const isWet = (d: Pick<DaySky, 'sky'> | null | undefined) => !!d && d.sky !== 'sun' && d.sky !== 'cloud'

/** 第 day 天（從 1 開始）住的那一站；哪天住哪一站只在 legs.ts 算。 */
export const stayOn = (t: Pick<Trip, 'stops'>, day: number): Stop | null => t.stops[stopOn(t, day - 1)] ?? null
/** 還沒有國家資料的城市，時區照最近的那個城市。 */
const OTHER: Record<string, string> = Object.fromEntries(Object.entries({
  'Europe/Paris': '巴黎 尼斯 法國', 'Europe/London': '倫敦 愛丁堡 英國', 'Europe/Madrid': '巴塞隆納 馬德里 西班牙', 'Europe/Berlin': '慕尼黑 柏林 法蘭克福 德國', 'Europe/Vienna': '維也納 薩爾茲堡 哈修塔特 奧地利', 'Europe/Prague': '布拉格 捷克', 'Europe/Budapest': '布達佩斯', 'Europe/Amsterdam': '阿姆斯特丹 荷蘭', 'Europe/Brussels': '布魯塞爾', 'Europe/Lisbon': '里斯本 葡萄牙',
  'Europe/Athens': '雅典 聖托里尼 希臘', 'Europe/Istanbul': '伊斯坦堡 土耳其', 'Europe/Copenhagen': '哥本哈根', 'Europe/Stockholm': '斯德哥爾摩', 'Europe/Helsinki': '赫爾辛基', 'Atlantic/Reykjavik': '冰島', 'Australia/Sydney': '雪梨 澳洲', 'Australia/Melbourne': '墨爾本', 'Pacific/Auckland': '奧克蘭 皇后鎮 紐西蘭', 'Asia/Dubai': '杜拜', 'Asia/Makassar': '峇里島',
  'Asia/Manila': '宿霧 長灘島 菲律賓', 'Pacific/Guam': '關島', 'Pacific/Palau': '帛琉', 'Asia/Shanghai': '上海 北京', 'Asia/Phnom_Penh': '吳哥窟', 'Indian/Maldives': '馬爾地夫',
}).flatMap(([z, names]) => names.split(' ').map((n) => [n, z])))
/** 那個地方的時區。美加很寬，照經度大概分。 */
export function zoneOf(s: Pick<Stop, 'place' | 'name' | 'at'>): string {
  const [, lon] = whereIs(s)
  if (s.place === 'usa') return lon < -150 ? 'Pacific/Honolulu' : lon < -114.5 ? 'America/Los_Angeles' : lon < -102 ? 'America/Denver' : lon < -87 ? 'America/Chicago' : 'America/New_York'
  if (s.place === 'canada') return lon < -118 ? 'America/Vancouver' : lon < -102 ? 'America/Edmonton' : lon < -90 ? 'America/Winnipeg' : 'America/Toronto'
  if (s.place === 'other') { const at = whereIs(s), c = CITIES.filter((x) => x.place === 'other').sort((x, y) => kmApart(x.at, at) - kmApart(y.at, at))[0]!; return OTHER[c.name]! }
  return (facts.zone as Record<string, string>)[s.place] ?? 'Asia/Taipei'
}
export interface Ask { day: number; date: string; place: string; /** 查的是哪個城市 */ name: string; /** 名字對不到城市：不猜位置，也不去查 */ lost?: true; /** 緯度、經度，只到小數一位：知道城市就夠，不透露人在哪 */ at: [number, number]; zone: string }
/** 某一天要查哪裡的天氣；沒有出發日或地點就是 null。 */
export function askFor(t: Trip, day: number): Ask | null {
  const s = stayOn(t, day)
  if (!t.start || !s) return null
  const at = whereIs(s), r = (n: number) => Math.round(n * 10) / 10
  // 只寫國家的，用主要城市查，並寫清楚是哪個城市
  const whole = isWholeCountry(s) && !s.at && s.place !== 'other', name = whole ? CITIES.filter((c) => c.place === s.place).sort((x, y) => kmApart(x.at, at) - kmApart(y.at, at))[0]?.name ?? s.name : s.name
  const lost = !s.at && !whole && !findCity(s.name).some((c) => c.place === s.place)
  return { day, date: addDays(t.start, day - 1), place: s.place, name, at: [r(at[0]), r(at[1])], zone: zoneOf(s), ...(lost ? { lost } : {}) }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** 把氣象局的資料收成一段一段，不重疊；看不懂的就不要。 */
export function hoursOf(raw: unknown): Hour[] {
  const list = (raw as { properties?: { timeseries?: unknown } })?.properties?.timeseries, out: Hour[] = []
  if (!Array.isArray(list)) return out
  let until = 0
  for (const x of list) {
    const at = Date.parse(x?.time), one = x?.data?.next_1_hours, six = x?.data?.next_6_hours, p = one ?? six
    const temp = num(x?.data?.instant?.details?.air_temperature), mm = num(p?.details?.precipitation_amount)
    if (!Number.isFinite(at) || at < until || temp === null || mm === null) continue
    const h = one ? 1 : 6
    out.push({ t: new Date(at).toISOString(), h, temp, mm, code: String(p.summary?.symbol_code ?? '').slice(0, 40) })
    until = at + h * 36e5
  }
  return out
}
const clock = (h: number) => `${String(Math.min(h, 23)).padStart(2, '0')}:${h > 23 ? '59' : '00'}`
/** 整理成一天一天，用當地的日期。白天（7 點到 21 點）才算；資料不到傍晚的那天不算數。 */
export function daysOf(hours: Hour[], zone: string): DaySky[] {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' })
  const by = new Map<string, (Hour & { from: number })[]>()
  for (const x of hours) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(x.t)).map((q) => [q.type, q.value])), date = `${p.year}-${p.month}-${p.day}`
    by.set(date, [...(by.get(date) ?? []), { ...x, from: +p.hour! }])
  }
  const out: DaySky[] = []
  for (const [date, all] of by) {
    if (Math.max(...all.map((x) => x.from + x.h)) < 18) continue
    // 幾天後的預報一段六小時，大半在半夜的不算白天
    const light = all.filter((x) => Math.min(x.from + x.h, 21) - Math.max(x.from, 7) >= x.h / 2), use = light.length ? light : all, [a, b] = light.length ? [7, 21] : [0, 24]
    const wet = use.filter((x) => x.mm >= (x.h === 1 ? 0.3 : 1)), has = (r: RegExp) => wet.some((x) => r.test(x.code))
    const clear = use.filter((x) => /^(clearsky|fair)/.test(x.code)).reduce((n, x) => n + x.h, 0), total = use.reduce((n, x) => n + x.h, 0)
    const temps = all.map((x) => x.temp)
    out.push({
      date, sky: has(/thunder/) ? 'storm' : has(/snow|sleet/) ? 'snow' : wet.length ? 'rain' : clear * 2 >= total ? 'sun' : 'cloud',
      low: Math.round(Math.min(...temps)), high: Math.round(Math.max(...temps)),
      wet: wet.length ? { from: clock(Math.max(a, Math.min(...wet.map((x) => x.from)))), to: clock(Math.min(b, Math.max(...wet.map((x) => x.from + x.h)))) } : null,
    })
  }
  return out
}
