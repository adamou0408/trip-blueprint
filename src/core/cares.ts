import data from '../data/facts.json'
import safety from '../data/safety.json'
import { entryKey, HOME_PASSPORT, knownEntry } from './entry'
import { FESTIVALS } from './festivals'
import type { Place } from './places'
import { addDays } from './road'
import type { Care, CareCat, CareSet, Fact, Range, Source, Trip } from './types'
import { festivalNear, onlyFar } from './wide'
import { monthOf } from './wishes'

/** 黃燈：出門前值得先知道的事。系統全部檢查，只把跟這趟、這些人有關的拿出來。 */
export const CARE_CAT: Record<CareCat, { name: string; icon: string }> = {
  body: { name: '身體和體力', icon: 'walk' }, family: { name: '小孩和長輩', icon: 'elder' }, season: { name: '天氣季節', icon: 'sun' }, crowd: { name: '人潮和營業', icon: 'needs' },
  move: { name: '交通', icon: 'move' }, money: { name: '錢', icon: 'coin' }, rule: { name: '安全和規定', icon: 'shield' }, talk: { name: '語言和吃', icon: 'food' },
}
export interface CareDef { cat: CareCat; name: string; /** 漏了就走不成，不能關掉 */ hard?: true; /** 換月份就要重查 */ monthly?: true }
export const CARE: Record<Care, CareDef> = {
  altitude: { cat: 'body', name: '高山症' }, walk: { cat: 'body', name: '走太多' }, days: { cat: 'body', name: '天數太趕' }, long: { cat: 'body', name: '飛太久' }, jetlag: { cat: 'body', name: '時差' }, temp: { cat: 'body', name: '太熱太冷', monthly: true },
  nap: { cat: 'family', name: '沒地方午睡' }, wheels: { cat: 'family', name: '推車輪椅難走' }, doctor: { cat: 'family', name: '就醫不方便' },
  typhoon: { cat: 'season', name: '颱風', monthly: true }, rain: { cat: 'season', name: '雨季', monthly: true }, snowroad: { cat: 'season', name: '大雪封路', monthly: true }, air: { cat: 'season', name: '空氣不好', monthly: true },
  holiday: { cat: 'crowd', name: '連假人潮', monthly: true }, early: { cat: 'crowd', name: '要早訂', monthly: true }, closed: { cat: 'crowd', name: '公休', monthly: true },
  local: { cat: 'move', name: '轉車多、不好移動' }, connect: { cat: 'move', name: '要轉機' }, lasttrain: { cat: 'move', name: '末班車早' }, licence: { cat: 'move', name: '駕照' }, mountain: { cat: 'move', name: '山路' },
  budget: { cat: 'money', name: '超過預算' }, surge: { cat: 'money', name: '旺季漲價', monthly: true }, refund: { cat: 'money', name: '不能免費取消' },
  crime: { cat: 'rule', name: '治安' }, alert: { cat: 'rule', name: '旅遊警示', hard: true }, visa: { cat: 'rule', name: '簽證', hard: true }, passport: { cat: 'rule', name: '護照效期', hard: true }, medicine: { cat: 'rule', name: '帶藥' },
  language: { cat: 'talk', name: '語言不通' }, allergy: { cat: 'talk', name: '過敏' }, veg: { cat: 'talk', name: '吃素' },
}
export const CARES = Object.keys(CARE) as Care[]

/** yes 要注意；soft 提一下就好；no 查過，沒事；unknown 還沒有資料 */
export interface Look { state: 'yes' | 'soft' | 'no' | 'unknown'; text: string; src?: Source }
export interface Flag extends Look { care: Care; /** 有人說一定要提醒 */ must: boolean }
export type CareTrip = Pick<Trip, 'members' | 'days' | 'wishes' | 'start' | 'month' | 'cap'> & Partial<Pick<Trip, 'groups' | 'facts' | 'passport' | 'stops'>>
export interface Case { t: CareTrip; range: Range | null; cheapest: number }

const at = (title: string, url: string): Source => ({ title, url, checkedAt: data.checkedAt })
/** 安全和就醫：官方來源，逐國查過。tone 是 unknown 的是查了但沒查完整。多洛米蒂沒有自己的就看義大利。 */
interface Checked { tone: Look['state']; text: string; sources: [string, string][] }
export interface Alert { by: string; level: Place['safety']; updated: string; region?: string; sources: [string, string][] }
const own = <T>(all: object, place: string): T | undefined => (all as Record<string, T>)[place] ?? (all as Record<string, T>)[entryKey(place)]
const first = (x: { sources: [string, string][] }): Source => ({ title: x.sources[0]![0], url: x.sources[0]![1], checkedAt: safety.checkedAt })
/** 國家資料查的是主要城市，離很遠的地方不拿來充數。 */
const lacks = (city: string): Look => ({ state: 'unknown', text: `還沒有${city}的資料` })
const told = (x: Checked | undefined, note = ''): Look => (x ? { state: x.tone, text: x.text + note, src: first(x) } : NONE)
export const SAFETY_CHECKED_AT = safety.checkedAt
export const alertOf = (place: string) => own<Alert>(safety.alert, place)
const climate = data.climate as Record<string, { city: string; url: string; high: number[]; low: number[]; rain: number[]; wet: number[] }>
export interface Weather { city: string; month: number; high: number; low: number; rain: number; wet: number; src: Source }
export function climateOf(place: string, month: number | null): Weather | null {
  const c = climate[place]
  return c && month ? { city: c.city, month, high: c.high[month - 1]!, low: c.low[month - 1]!, rain: c.rain[month - 1]!, wet: c.wet[month - 1]!, src: at(`維基百科：${c.city.split('，')[0]}氣候`, c.url) } : null
}
/** 跟台灣差幾小時，照那個月算，夏令時間才對。 */
export function hoursApart(place: string, t: Pick<Trip, 'start' | 'month'>): number | null {
  const zone = (data.zone as Record<string, string>)[place]
  if (!zone) return null
  const d = new Date(t.start ? `${t.start}T04:00:00Z` : Date.UTC(2027, (t.month ?? 4) - 1, 15, 4)), wall = (z: string) => Date.parse(`${d.toLocaleString('sv-SE', { timeZone: z }).replace(' ', 'T')}Z`)
  return (wall(zone) - wall('Asia/Taipei')) / 3600000
}
/** 這趟（或那個月）有沒有碰上。 */
const meets = (from: string, to: string, t: CareTrip) => (t.start ? t.start <= to && addDays(t.start, t.days - 1) >= from : !!t.month && +from.slice(5, 7) <= t.month && t.month <= +to.slice(5, 7))
export const festivalsMet = (place: string, t: CareTrip) => FESTIVALS.filter((f) => f.place === place && festivalNear(f, t) && (t.start && f.on ? f.on.some((d) => meets(d, d, t)) : meets(f.from, f.to, t)))
export const breaksMet = (place: string, t: CareTrip) => data.breaks.filter((b) => (b.place === place || b.place === 'taiwan') && meets(b.from, b.to, t))

const need = (t: CareTrip, x: string) => t.members.some((m) => m.needs.includes(x))
const drives = (t: CareTrip) => !!t.groups?.includes('drive') || t.members.some((m) => m.duties?.includes('drive'))
const family = (t: CareTrip) => t.members.some((m) => m.age !== 'adult')
const PEAK = ['dolomites', 'switzerland'], FLAT = ['singapore', 'hongkong', 'macau']
/** 跟這趟沒關係的就不提，例如沒有人開車就不說駕照。 */
const ABOUT: Partial<Record<Care, (p: Place, t: CareTrip) => boolean>> = {
  altitude: (p, t) => !FLAT.includes(p.id) && (PEAK.includes(p.id) || !!t.groups?.includes('mountain') || t.wishes.some((w) => w === 'nature' || w === 'snow')),
  long: (p) => !!p.hours, jetlag: (p) => p.id !== 'taiwan', connect: (p) => !!p.hours && p.hours[1] > 6,
  nap: (_p, t) => t.members.some((m) => m.age === 'kid') || need(t, '要午睡'), wheels: (_p, t) => family(t) || need(t, '要推車'), doctor: (_p, t) => family(t),
  typhoon: (p) => p.id in data.typhoon || p.id === 'macau' || p.id === 'thailand',
  snowroad: (p, t) => (PEAK.includes(p.id) || t.wishes.includes('snow')) && [null, 11, 12, 1, 2, 3, 4].includes(monthOf(t)), air: (p) => ['thailand', 'korea', 'vietnam'].includes(p.id),
  licence: (p, t) => p.id !== 'taiwan' && drives(t), mountain: (_p, t) => drives(t),
  alert: (p) => p.id !== 'taiwan', visa: (p) => p.id !== 'taiwan', passport: (p) => p.id !== 'taiwan', medicine: (p, t) => p.id !== 'taiwan' && need(t, '要固定吃藥'),
  language: (p) => p.id !== 'taiwan', allergy: (_p, t) => need(t, '會過敏'), veg: (_p, t) => need(t, '吃素'),
}
export const concerns = (care: Care, p: Place, t: CareTrip) => ABOUT[care]?.(p, t) ?? true

const no = (text: string, src?: Source): Look => ({ state: 'no', text, ...(src ? { src } : {}) }), yes = (text: string, src?: Source): Look => ({ state: 'yes', text, ...(src ? { src } : {}) }), soft = (text: string, src?: Source): Look => ({ state: 'soft', text, ...(src ? { src } : {}) })
const NONE: Look = { state: 'unknown', text: '還沒有資料' }, WHEN: Look = { state: 'unknown', text: '選了月份才知道' }
const wan = (n: number) => `${Math.round(n / 1000) / 10} 萬`
/** 手上的資料能回答的才寫；沒寫在這裡的就是還沒有資料。 */
const RULE: Partial<Record<Care, (p: Place, c: Case) => Look>> = {
  altitude: (p) => (p.id === 'switzerland' ? yes('少女峰站 3,454 公尺；2,450 公尺以上就要留意', at('瑞士旅遊局：少女峰', 'https://www.myswitzerland.com/en-au/destinations/jungfraujoch/')) : NONE),
  walk: (p) => (p.id === 'dolomites' ? yes('步道和海拔要挑過') : p.id === 'italy' ? soft('石板路多，鞋子要好走') : NONE),
  wheels: (p) => (p.id === 'italy' ? yes('石板路不好推車') : NONE),
  days: (p, { t }) => (t.days < p.minDays ? yes(`建議至少 ${p.minDays} 天`) : no('天數夠')),
  long: (p, { t }) => (!p.hours ? no('不用飛') : p.hours[1] >= (family(t) ? 6 : 8) ? yes(`飛 ${p.hours[0]} 小時以上`) : no(`飛 ${p.hours[0]} 小時起`)),
  jetlag: (p, { t }) => { const h = hoursApart(p.id, t); return h === null ? NONE : Math.abs(h) >= 4 ? yes(`差 ${Math.abs(h)} 小時`) : no(h ? `只差 ${Math.abs(h)} 小時` : '沒有時差') },
  temp: (p, { t }) => { const w = climateOf(p.id, monthOf(t)), far = onlyFar(t, p.id); return !monthOf(t) ? WHEN : far ? lacks(far.name) : !w ? NONE : w.high >= 32 ? yes(`白天平均 ${w.high} 度（${w.city}）`, w.src) : w.low <= 0 ? yes(`清晨平均 ${w.low} 度（${w.city}）`, w.src) : no(`${w.low} 到 ${w.high} 度（${w.city}）`, w.src) },
  rain: (p, { t }) => { const w = climateOf(p.id, monthOf(t)), far = onlyFar(t, p.id); return !monthOf(t) ? WHEN : far ? lacks(far.name) : !w ? NONE : w.rain >= 200 || w.wet >= 15 ? yes(`一個月約 ${w.wet} 天下雨（${w.city}）`, w.src) : no(`約 ${w.wet} 天下雨（${w.city}）`, w.src) },
  typhoon: (p, { t }) => {
    const m = monthOf(t), r = (data.typhoon as Record<string, number[]>)[p.id]
    if (!r) return NONE
    const src = at('颱風季節說明', (data.typhoonUrl as Record<string, string>)[p.id] ?? data.typhoonUrl['*'])
    return !m ? WHEN : m >= r[0]! && m <= r[1]! ? yes(`${r[0]} 到 ${r[1]} 月是颱風季，留一天彈性`, src) : no('不在颱風季', src)
  },
  air: (p, { t }) => { const m = monthOf(t); return p.id !== 'thailand' ? NONE : !m ? WHEN : m === 12 || m <= 4 ? yes('北部燒田，空氣可能很差', at('IQAir：泰國燒田季', 'https://www.iqair.com/newsroom/thailand-2021-burning-season')) : no('不在燒田季') },
  holiday: (p, { t }) => { const b = breaksMet(p.id, t)[0]; return !monthOf(t) ? WHEN : b ? yes(`${t.start ? '碰上' : '那個月有'}${b.name}`, at(b.name, b.url)) : { state: 'unknown', text: '只查過幾個大連假' } },
  early: (p, { t }) => { const f = festivalsMet(p.id, t)[0]; return !monthOf(t) ? WHEN : f ? yes(`${f.name}，住宿要早訂`, at(f.name, f.src)) : NONE },
  local: (p, { t }) => (onlyFar(t, p.id) ? lacks(onlyFar(t, p.id)!.name) : p.ease < 3 ? yes(p.easeNote) : no(p.easeNote)),
  connect: (p) => (p.id === 'switzerland' ? yes('沒查到直飛，要轉機') : NONE),
  licence: (p) => (p.id === 'japan' ? yes('要帶駕照的日文譯本', at('東京警視廳：台灣駕照', 'https://www.keishicho.metro.tokyo.lg.jp/multilingual/other/taiwanese/index.files/gaikokumenkyo_taiwan.pdf')) : NONE),
  budget: (_p, { t, range, cheapest }) => (!range ? { state: 'unknown', text: '花費資料不足' } : t.cap ? (range[0] > t.cap ? yes('最低也超過預算') : range[1] > t.cap ? yes('可能超過預算') : no('在預算內')) : range[0] > cheapest * 2 ? yes(`最低 ${wan(range[0])}，比最省的貴兩倍以上`) : no('還沒設預算')),
  alert: (p) => {
    const a = alertOf(p.id)
    if (!a) return NONE
    const word = { home: '本國', grey: '灰色', yellow: '黃色', orange: '橙色' }[a.level], src = first(a)
    return a.level === 'orange' || a.level === 'yellow' ? yes(`${a.by}警示：${word}${a.region ? `，${a.region}` : ''}`, src) : a.region ? soft(`${a.by}${word}，但${a.region}`, src) : no(`${a.by}${word}，一般提醒`, src)
  },
  crime: (p) => told(own<Checked>(safety.crime, p.id)),
  doctor: (p) => { const d = own<Checked & { ambulance: string; police: string }>(safety.doctor, p.id); return told(d, d && `（救護車 ${d.ambulance}，報警 ${d.police}）`) },
  lasttrain: (p) => { const l = own<Checked & { where: string }>(safety.lasttrain, p.id); return told(l, l && `（${l.where}）`) },
  visa: (p, { t }) => {
    const k = knownEntry(p.id), home = (t.passport ?? HOME_PASSPORT) === HOME_PASSPORT
    return !home ? NONE : p.entry === 'apply' ? yes(p.entryNote, k?.sources[0]) : k ? no(k.rule.todo ? `${k.rule.visa}，${k.rule.todo}` : k.rule.visa, k.sources[0]) : { state: 'unknown', text: '沒找到官方規定' }
  },
  passport: (p, { t }) => { const k = knownEntry(p.id), x = k?.rule.passport; return !x || (t.passport ?? HOME_PASSPORT) !== HOME_PASSPORT ? { state: 'unknown', text: '沒找到官方規定' } : soft(x, k!.sources[0]) },
  language: (p) => {
    if (['hongkong', 'macau', 'singapore'].includes(p.id)) return no('說中文能通')
    if (['usa', 'canada'].includes(p.id)) return soft('講英文')
    const s = (data.english.score as Record<string, number>)[p.id], src = at('EF 英文能力指標 2026', data.english.url)
    return !s ? NONE : s < 500 ? soft(`英文不太通（指標 ${s} 分）`, src) : no(`英文還可以（指標 ${s} 分）`, src)
  },
}
/** AI 查到、人採用過的。跟月份有關的，換了月份就不算。 */
export function factOf(t: Pick<Trip, 'start' | 'month'> & Partial<Pick<Trip, 'facts'>>, place: string, key: string): Fact | null {
  const f = t.facts?.[place]?.[key]
  return f && (f.month === undefined || f.month === monthOf(t)) ? f : null
}
/** 一件事在一個地方怎麼樣。查到的事實優先，其次是手上的資料。 */
export function look(care: Care, p: Place, c: Case): Look {
  const f = factOf(c.t, p.id, care)
  if (f) return { state: f.tone === 'warn' ? 'yes' : 'no', text: f.text, ...(f.src ? { src: f.src } : {}) }
  return RULE[care]?.(p, c) ?? NONE
}
export const isOff = (care: Care, set: CareSet) => set[care] === 'off' && !CARE[care].hard
/** 要亮的黃燈：一定要提醒的排前面，沒有資料也照樣說。 */
export function flagsOf(p: Place, set: CareSet, c: Case): Flag[] {
  const out = CARES.filter((k) => !isOff(k, set) && concerns(k, p, c.t)).map((care): Flag => ({ care, must: set[care] === 'must', ...look(care, p, c) })).filter((f) => f.state === 'yes' || f.state === 'soft' || (f.must && f.state === 'unknown'))
  const rank = (f: Flag) => (f.must ? 0 : CARE[f.care].hard && f.state === 'yes' ? 1 : f.state === 'yes' ? 2 : 3)
  return out.sort((a, b) => rank(a) - rank(b))
}
/** 還沒有資料、可以請 AI 查的。跟月份有關的，沒有月份查不了。 */
export const unknownOf = (p: Place, set: CareSet, c: Case) => CARES.filter((k) => !isOff(k, set) && concerns(k, p, c.t) && look(k, p, c).state === 'unknown' && !(CARE[k].monthly && !monthOf(c.t)))
/** 換成新的設定：以前是勾哪幾件，沒勾的就是不提醒。 */
export function oldCares(x: object): Record<string, CareSet> {
  const was = (x as { cares?: Record<string, string[]> }).cares ?? {}, map: Record<string, Care[]> = { money: ['budget'], move: ['local'], family: ['walk', 'wheels'], days: ['days'], long: ['long'] }
  return Object.fromEntries(Object.entries(was).map(([m, on]) => [m, Object.fromEntries(Object.entries(map).filter(([k]) => !on.includes(k)).flatMap(([, v]) => v.map((c) => [c, 'off' as const])))]))
}
