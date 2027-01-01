import { alertOf, CARE, climateOf, concerns, factOf, festivalsMet, flagsOf, hoursApart, look, SAFETY_CHECKED_AT, unknownOf, type CareTrip } from './cares'
import { knownEntry, HOME_PASSPORT } from './entry'
import type { Candidate } from './estimate'
import { kmOf, PLACES_CHECKED_AT } from './places'
import type { Care, CareSet, CostKey, Range, Source, Trip } from './types'
import { monthOf } from './wishes'
import { COST_NAME, WISH_WORD } from './words'

/** 一格：大字、小字、點開看到的完整說明和來源。v 是拿來比大小的數字。 */
export interface Cell { text: string; note: string; known: boolean; warn?: boolean; full: string; src?: Source; basis: string; v?: number }
export interface Row { id: string; name: string; cells: Cell[]; /** 這一列比較好的是哪幾個 */ best: number[] }
export interface Group { id: string; name: string; icon: string; rows: Row[] }
export interface Versus { says: { need: string; who: string }[]; groups: Group[]; /** 每個地方都一樣的 */ same: Row[]; /** 全部都還沒查到的 */ blank: string[] }

const UNKNOWN: Cell = { text: '還沒查到', note: '', known: false, full: '還沒查到，可以請 AI 查', basis: '' }
/** 兩頭用同一個單位，才看得出差多少。 */
const span = (r: Range) => { const big = r[1] >= 10000, f = (n: number) => `${big ? Math.round(n / 1000) / 10 : Math.round(n / 100) * 100}`; return `${f(r[0]) === f(r[1]) ? f(r[0]) : `${f(r[0])}–${f(r[1])}`}${big ? '萬' : ''}` }
const DRAFT = `${PLACES_CHECKED_AT} 的草稿`
const cell = (text: string, x: Partial<Cell> = {}): Cell => ({ text, note: '', known: true, full: [text, x.note].filter(Boolean).join('，'), basis: DRAFT, ...x })
/** 最小（或最大）的那幾個；全部一樣就沒有誰比較好。 */
function best(cells: Cell[], want: 'low' | 'high' | null): number[] {
  const vs = cells.map((c) => c.v), have = vs.filter((v): v is number => v !== undefined)
  if (!want || have.length < 2) return []
  const top = want === 'low' ? Math.min(...have) : Math.max(...have)
  return have.every((v) => v === top) ? [] : vs.flatMap((v, i) => (v === top ? [i] : []))
}
/** 把兩三個地方攤開來比。只用手上有的資料，沒有的就說還沒查到。 */
export function versus(t: Trip, list: Candidate[], set: CareSet): Versus {
  const n = Math.max(1, t.members.length), m = monthOf(t), ct: CareTrip = t, kase = (c: Candidate) => ({ t: ct, range: c.range, cheapest: c.cheapest })
  const row = (id: string, name: string, want: 'low' | 'high' | null, f: (c: Candidate) => Cell): Row => { const cells = list.map((c) => { const x = factOf(t, c.place.id, id); return x ? cell(x.text, { warn: x.tone === 'warn', ...(x.src ? { src: x.src } : {}), basis: '', v: x.tone === 'warn' ? 0 : 1 }) : f(c) }); return { id, name, cells, best: best(cells, want) } }
  const mid = (r: Range) => (r[0] + r[1]) / 2, money = (r: Range | null | undefined, note = ''): Cell => (r ? cell(span(r), { note, v: mid(r), full: `${span(r)} 元${note && `，${note}`}`, basis: `估計，不是報價。${DRAFT}` }) : UNKNOWN)
  const care = (k: Care, name = CARE[k].name) => row(k, name, 'high', (c) => { if (!concerns(k, c.place, ct)) return cell('—', { full: '這裡不用擔心這一項' }); const l = look(k, c.place, kase(c)); return l.state === 'unknown' ? { ...UNKNOWN, full: l.text } : cell(l.text.split('（')[0]!, { note: l.text.split('（')[1]?.replace('）', '') ?? '', full: l.text, warn: l.state === 'yes', v: l.state === 'yes' ? 0 : 1, basis: l.src ? '' : DRAFT, ...(l.src ? { src: l.src } : {}) }) })
  const relevant = (ks: Care[]) => ks.filter((k) => set[k] !== 'off' && list.some((c) => concerns(k, c.place, ct)))
  const weather = (f: (w: NonNullable<ReturnType<typeof climateOf>>) => Cell) => (c: Candidate) => { const w = climateOf(c.place.id, m); return w ? f(w) : { ...UNKNOWN, full: m ? UNKNOWN.full : '選了月份才知道' } }
  const all: Group[] = [
    { id: 'money', name: '花費', icon: 'coin', rows: [
      row('total', '全家合計', 'low', (c) => money(c.range, `${n} 人 ${t.days} 天`)),
      row('day', '每人每天', 'low', (c) => money(c.range && [c.range[0] / n / t.days, c.range[1] / n / t.days])),
      ...(['food', 'stay', 'move', 'ticket'] as CostKey[]).map((k) => row(`cost.${k}`, COST_NAME[k], 'low', (c) => money(c.parts?.[k]))),
    ] },
    { id: 'road', name: '路上', icon: 'plane', rows: [
      row('fly', '飛多久', 'low', ({ place: p }) => (p.hours ? cell(`${p.hours[0]}${p.hours[1] > p.hours[0] ? `–${p.hours[1]}` : ''} 小時`, { v: p.hours[0], note: kmOf(p.id) ? `直線約 ${kmOf(p.id)!.toLocaleString('en-US')} 公里` : '' }) : cell('不用飛', { v: 0 }))),
      ...relevant(['connect']).map((k) => care(k)),
      row('local', '當地移動', 'high', ({ place: p }) => cell(['', '要開車', '要安排', '好移動'][p.ease]!, { note: p.easeNote, v: p.ease, warn: p.ease < 3 })),
      row('jetlag', '時差', 'low', (c) => { const h = hoursApart(c.place.id, t); return h === null ? UNKNOWN : cell(h ? `${Math.abs(h)} 小時` : '沒有', { v: Math.abs(h), basis: '照時區算的' }) }),
      ...relevant(['lasttrain', 'licence', 'mountain']).map((k) => care(k)),
    ] },
    { id: 'month', name: m ? `${m} 月` : '那個月', icon: 'sun', rows: [
      row('temp', '氣溫', null, weather((w) => cell(`${w.low} 到 ${w.high} 度`, { note: w.city, warn: w.high >= 32 || w.low <= 0, src: w.src, basis: '多年平均' }))),
      row('rain', '下雨', 'low', weather((w) => cell(`約 ${w.wet} 天`, { note: `${w.rain} 毫米，${w.city}`, v: w.wet, warn: w.rain >= 200 || w.wet >= 15, src: w.src, basis: '多年平均；各地算法略有不同' }))),
      ...relevant(['typhoon', 'air', 'snowroad', 'holiday']).map((k) => care(k)),
      row('fest', '節慶', null, (c) => { const f = m ? festivalsMet(c.place.id, t) : []; return f.length ? cell(f[0]!.name, { note: f.length > 1 ? `等 ${f.length} 個` : '', full: f.map((x) => x.name).join('、'), src: { title: f[0]!.name, url: f[0]!.src, checkedAt: PLACES_CHECKED_AT } }) : { ...UNKNOWN, full: m ? '手上的節慶表沒有' : '選了月份才知道' } }),
    ] },
    { id: 'want', name: '你想要的', icon: 'heart', rows: t.wishes.map((w, i) => row(`wish.${w}`, WISH_WORD[w], 'high', (c) => { const f = c.fits[i]!; return cell(f.ok ? '有' : f.none ? '沒有' : '不多', { full: f.text, v: f.ok ? 2 : f.none ? 0 : 1, warn: !f.ok, ...(f.src ? { src: { title: f.text, url: f.src, checkedAt: PLACES_CHECKED_AT } } : { basis: `判斷，不是查來的。${DRAFT}` }) }) })) },
    { id: 'fit', name: '適合你們嗎', icon: 'needs', rows: [...relevant(['walk', 'nap', 'wheels', 'doctor', 'altitude']), ...relevant(['language', 'allergy', 'veg'])].map((k) => care(k)) },
    { id: 'rule', name: '麻煩的事', icon: 'shield', rows: [
      row('visa', '簽證', 'high', (c) => { const p = c.place, k = (t.passport ?? HOME_PASSPORT) === HOME_PASSPORT ? knownEntry(p.id) : null; return p.id === 'taiwan' ? cell('不用', { v: 1 }) : k ? cell(p.entry === 'apply' ? '要先辦' : '免簽', { full: [k.rule.visa, k.rule.stay, k.rule.todo].filter(Boolean).join('；'), v: p.entry === 'apply' ? 0 : 1, warn: p.entry === 'apply', ...(k.sources[0] ? { src: k.sources[0] } : {}), basis: '' }) : { ...UNKNOWN, full: '沒找到官方規定' } }),
      ...relevant(['passport']).map((k) => care(k)),
      row('alert', '官方警示', 'high', ({ place: p }) => { const a = alertOf(p.id), s = a?.sources[0]; return cell({ home: '本國', grey: '灰色', yellow: '黃色', orange: '橙色' }[p.safety], { note: a?.region ?? '', full: [a ? `${a.by}：${p.safetyNote}` : p.safetyNote, a?.region].filter(Boolean).join('，'), v: { home: 3, grey: 3, yellow: 1, orange: 0 }[p.safety], warn: p.safety === 'yellow' || p.safety === 'orange', ...(s ? { src: { title: s[0], url: s[1], checkedAt: SAFETY_CHECKED_AT }, basis: '' } : {}) }) }),
      ...relevant(['crime', 'medicine']).map((k) => care(k)),
      row('lights', '黃燈', 'low', (c) => { const f = flagsOf(c.place, set, kase(c)).filter((x) => x.state === 'yes'), u = unknownOf(c.place, set, kase(c)).length; return cell(`${f.length} 件`, { note: u ? `${u} 件沒資料` : '', full: f.map((x) => `${CARE[x.care].name}：${x.text}`).join('\n') || '目前沒有', v: f.length, warn: f.length > 0, basis: u ? `另外 ${u} 件還沒有資料，不代表沒事` : '' }) }),
    ] },
  ]
  const blank = all.flatMap((g) => g.rows).filter((r) => r.cells.every((c) => !c.known)), same = all.flatMap((g) => g.rows).filter((r) => r.cells.every((c) => c.known && c.text === r.cells[0]!.text && c.full === r.cells[0]!.full))
  const find = (id: string) => all.flatMap((g) => g.rows).find((r) => r.id === id), who = (r?: Row) => (r?.best.length && r.best.length < list.length ? r.best.map((i) => list[i]!.place.name).join('、') : '')
  const full = list.filter((c) => c.fits.length && c.fits.every((f) => f.ok)), lights = find('lights')
  const says = [
    { need: '想省錢', who: who(find('total')) }, { need: '想要的都有', who: full.length < list.length ? full.map((c) => c.place.name).join('、') : '' },
    { need: '少飛一點', who: who(find('fly')) }, { need: m ? `${m} 月少下雨` : '', who: who(find('rain')) }, { need: '要注意的最少', who: who(lights) },
  ].filter((s) => s.need && s.who)
  return { says, groups: all.map((g) => ({ ...g, rows: g.rows.filter((r) => !blank.includes(r) && !same.includes(r)) })).filter((g) => g.rows.length), same, blank: blank.map((r) => r.name) }
}
