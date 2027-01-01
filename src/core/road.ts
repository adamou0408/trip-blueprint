import type { Day, Item, Trip } from './types'

/** 當地時間，寫成 2027-04-03T09:12。 */
export const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const gap = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5)
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)

export interface Now {
  /** unset 還沒選出發日；before 還沒出發；during 旅途中；after 回家了 */
  phase: 'unset' | 'before' | 'during' | 'after'
  toGo: number
  day: number
  today: Day | null
  next: Item | null
  /** 離開始還有幾分鐘，負的代表已經過了 */
  minutes: number | null
  then: Item | null
  /** 今天都做完了，可以看明天 */
  tomorrow: { day: number; plan: Day } | null
}
/** 現在該做什麼。只看行程和勾選，不猜路程時間。 */
export function nowOf(t: Trip, at: string): Now {
  const none: Now = { phase: 'unset', toGo: 0, day: 0, today: null, next: null, minutes: null, then: null, tomorrow: null }
  if (!t.start || !t.plan.length) return none
  const n = gap(t.start, at.slice(0, 10))
  if (n < 0) return { ...none, phase: 'before', toGo: -n }
  const today = t.plan[n]
  if (!today) return { ...none, phase: 'after' }
  const left = today.items.filter((i) => !t.progress[i.id])
  const next = left[0] ?? null
  const plan = t.plan[n + 1]
  return { phase: 'during', toGo: 0, day: n + 1, today, next, minutes: next ? mins(next.time) - mins(at.slice(11, 16)) : null, then: left[1] ?? null, tomorrow: plan ? { day: n + 2, plan } : null }
}

export interface Weather { kind: 'sun' | 'cloud' | 'rain'; simulated: true }
/** 模擬的天氣：同一天同一地永遠一樣。之後換成真的氣象資料。 */
export function weatherOf(t: Trip, day: number): Weather {
  const seed = [...`${t.stops[0]?.place}${t.start}`].reduce((n, c) => n + c.charCodeAt(0), 0) + day
  return { kind: (['sun', 'rain', 'sun', 'cloud'] as const)[seed % 4]!, simulated: true }
}
