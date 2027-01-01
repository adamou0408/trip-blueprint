import type { Day, Item, Spot } from './types'

const MEAL = /餐|吃|市場|夜市/, LOGI = /火車|飛機|搭|開車|機場|公車|車站|回家|出發|入境|入住|退房|行李|休息|午睡|明天|早餐|回房/, LOOSE = /^(?:附近走走|今天的重點|睡晚一點)$/
type Title = Pick<Item, 'title'>
type Plan = (Pick<Day, 'kind' | 'title'> & { items: Title[] })[]
type Spots = Pick<Spot, 'name'>[]
/** 只有一個名字、還沒決定去哪裡的。 */
export const isVague = (title: string) => LOOSE.test(title.trim())
export const isMeal = (title: string) => MEAL.test(title)
export const isLogi = (title: string) => LOGI.test(title)
/** 算不算去一個地方：清單裡的景點，或不是吃飯、交通、休息的事。 */
export const isSight = (spots: Spots, i: Title) => spots.some((s) => i.title.includes(s.name)) || !(isVague(i.title) || MEAL.test(i.title) || LOGI.test(i.title))

/** 一天有多滿：移動日、去兩個地方以上算 1，只去一個地方算 0.4，沒有就是 0。看真的排了什麼，不看標成什麼。 */
const weigh = (move: boolean, n: number) => (move || n > 1 ? 1 : n * 0.4)
/** 這天去幾個地方；只寫了主題、還沒寫時間表的重點日，照主題算。 */
export const sightsIn = (spots: Spots, d: Plan[number]) => (d.items.length || d.kind !== 'main' ? d.items.filter((i) => isSight(spots, i)).length : d.title.split('、').length)
export const loadOf = (spots: Spots, d: Plan[number]) => weigh(d.kind === 'move', sightsIn(spots, d))
const total = (plan: Plan, spots: Spots) => plan.reduce((n, d) => n + loadOf(spots, d), 0)
/** 去兩個地方以上，或整天移動的。 */
export const busyDays = (plan: Plan, spots: Spots) => plan.filter((d) => loadOf(spots, d) === 1).length
/** 1 輕鬆、2 剛好、3 很滿。每日行程和分享版用同一個判斷。 */
export const paceOf = (plan: Plan, spots: Spots): 1 | 2 | 3 => (overBy(plan, spots) > 0 ? 3 : total(plan, spots) / Math.max(1, plan.length) > 0.45 ? 2 : 1)
/** 要少掉多少，才不算很滿。 */
export const overBy = (plan: Plan, spots: Spots) => { const x = total(plan, spots) - plan.length * 0.8; return x > 1e-9 ? x : 0 }
