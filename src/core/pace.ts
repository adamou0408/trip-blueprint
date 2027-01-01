import type { Day } from './types'

/** 1 輕鬆、2 剛好、3 很滿：看有幾天是重點或移動。每日行程和分享版用同一個判斷。 */
export const busyDays = (plan: Pick<Day, 'kind'>[]) => plan.filter((d) => d.kind === 'main' || d.kind === 'move').length
export const paceOf = (plan: Pick<Day, 'kind'>[]): 1 | 2 | 3 => { const x = busyDays(plan) / Math.max(1, plan.length); return x > 0.8 ? 3 : x > 0.55 ? 2 : 1 }
/** 要有幾天改輕鬆，才不算很滿。 */
export const overBy = (plan: Pick<Day, 'kind'>[]) => Math.max(0, busyDays(plan) - Math.floor(plan.length * 0.8 + 1e-9))
