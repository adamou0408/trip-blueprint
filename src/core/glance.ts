import { placeOf } from './places'
import type { Shared } from './share'
import type { Day } from './types'

type Seen = Pick<Shared, 'party' | 'groups' | 'stops' | 'plan' | 'spots'>
export interface Glance {
  abroad: boolean
  /** 日本・大阪 */
  where: string[]
  /** 適合誰 */
  fit: { icon: string; text: string }[]
  /** 最多三個亮點，以及排在第幾天、在哪裡 */
  best: { name: string; day: number | null; place: string }[]
  /** 1 輕鬆、2 剛好、3 很滿；由每天的安排算出來 */
  pace: 1 | 2 | 3
  paceWhy: string
}
export const PACE = { 1: '輕鬆', 2: '剛好', 3: '很滿' } as const
/** 第幾天在哪一站，0 開始。 */
const stopOn = (x: Seen, day: number) => { let n = 0; for (const s of x.stops) { n += s.nights; if (day < n) return s.place } return x.stops.at(-1)?.place ?? 'taiwan' }
/** 一件事配哪張圖：看名字；看不出來就看那天的類型，再不然用當地的風景。 */
export type ArtKind = 'fish' | 'market' | 'sunset' | 'light' | 'raft' | 'fort' | 'shrine' | 'museum' | 'plane' | 'train' | 'car' | 'sleep' | 'park' | 'make' | 'animal' | 'rides' | 'spa' | 'snow' | 'food' | 'mountain' | 'lake' | 'night' | 'canal' | 'place'
const ART: [RegExp, ArtKind][] = [
  [/鹿|動物|農場|牧場/, 'animal'], [/水族|鯨|海豚|浮潛|潛水/, 'fish'], [/樂園|遊樂|迪士尼|影城/, 'rides'], [/溫泉|泡湯/, 'spa'], [/滑雪|雪祭|玩雪/, 'snow'], [/竹筏|遊船|搭船/, 'raft'], [/燈塔|海岸/, 'light'], [/機場|飛/, 'plane'], [/步道|登山|健行|高山/, 'mountain'],
  [/古堡|城堡|城跡/, 'fort'], [/神社|寺|廟|宮/, 'shrine'], [/美術|博物|科學館|展覽/, 'museum'], [/手作|體驗課|工藝/, 'make'], [/威尼斯|運河|水都/, 'canal'], [/夜景|煙火/, 'night'], [/夜市|市場|市集|老街|商店街/, 'market'], [/夕陽|海邊|海灘|沙灘|小島|海島/, 'sunset'], [/火車|高鐵|鐵路/, 'train'], [/開車|自駕|還車|領車/, 'car'],
  [/公園|花園/, 'park'], [/湖|潭/, 'lake'], [/山/, 'mountain'], [/餐|吃|拉麵|小吃|美食/, 'food'],
]
export function artFor(name: string, kind?: Day['kind'], title = ''): ArtKind {
  if (kind === 'rest') return 'sleep'
  for (const t of [name, title]) { const hit = ART.find(([r]) => r.test(t)); if (hit) return hit[1] }
  return kind === 'move' ? 'train' : 'place'
}
/** 別人的行程，一眼看出吸不吸引我。只整理行程裡有的，不加形容。 */
export function glance(x: Seen): Glance {
  const dayOf = (name: string) => x.plan.findIndex((d) => d.title.includes(name) || d.items.some((i) => i.title.includes(name)))
  const best: Glance['best'] = []
  const add = (name: string, day: number) => { if (best.length < 3 && !best.some((b) => b.name === name || (day >= 0 && b.day === day + 1 && x.plan[day]!.title === name))) best.push({ name, day: day < 0 ? null : day + 1, place: day < 0 ? x.stops[0]?.place ?? 'taiwan' : stopOn(x, day) }) }
  // 一定要去而且真的排進去的最優先，再來是重點日、想去的
  const must = x.spots.filter((s) => s.kind === 'must')
  for (const s of must) if (dayOf(s.name) >= 0) add(s.name, dayOf(s.name))
  x.plan.forEach((d, i) => { if (d.kind === 'main') add(d.title, i) })
  for (const s of [...must, ...x.spots]) add(s.name, dayOf(s.name))
  const busy = x.plan.filter((d) => d.kind === 'main' || d.kind === 'move').length, n = Math.max(1, x.plan.length)
  const { kid, elder } = x.party, has = (g: string) => x.groups.includes(g)
  const countries = [...new Set(x.stops.map((s) => placeOf(s.place).name))]
  const fit: Glance['fit'] = []
  if (elder) fit.push({ icon: 'elder', text: '帶長輩' })
  if (kid) fit.push({ icon: 'kid', text: '帶小孩' })
  if (!elder && !kid) fit.push({ icon: 'adult', text: '大人同行' })
  if (has('families')) fit.push({ icon: 'families', text: '多個家庭' })
  if (has('drive')) fit.push({ icon: 'drive', text: '會開車' })
  if (has('mountain')) fit.push({ icon: 'mountain', text: '能走山路' })
  return {
    abroad: x.stops.some((s) => s.place !== 'taiwan'),
    where: countries.length === 1 ? [...new Set([countries[0]!, ...x.stops.map((s) => s.name)])].slice(0, 3) : countries, fit, best,
    pace: busy / n > 0.8 ? 3 : busy / n > 0.55 ? 2 : 1, paceWhy: `${x.plan.length} 天裡有 ${x.plan.length - busy} 天輕鬆或休息`,
  }
}
