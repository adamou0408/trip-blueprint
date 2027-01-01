import { unplaced } from './hopes'
import { nowOf } from './road'
import { stayOn } from './weather'
import type { Duty, Trip } from './types'

/** 分工只決定先看到什麼，不影響能做什麼。可以多選，也可以不選。 */
export const DUTY: Record<Duty, { name: string; icon: string }> = {
  drive: { name: '開車', icon: 'drive' }, scout: { name: '找景點', icon: 'pick' }, follow: { name: '跟著走', icon: 'bag' },
}
export interface Mine {
  duties: Duty[]
  /** 只想跟著走：不請他想東西，要意見只給選項 */
  simple: boolean
  /** 開車的人：下一個要開到的地方。車程和停車不猜，交給地圖查 */
  goal: { title: string; time: string; query: string } | null
  /** 找景點的人：還沒決定的 */
  open: { name: string; must: boolean }[]
}
/** 「搭車到住處」要找的是「住處」。 */
const spot = (title: string) => title.replace(/^(開車|搭.{0,3}?|走路?)?(去|到|往)/, '').trim() || title
/** 同一份行程，依分工先看到自己需要的。 */
export function mineOf(t: Trip, id: string, at: string): Mine {
  const duties = t.members.find((m) => m.id === id)?.duties ?? []
  const n = nowOf(t, at)
  const next = n.phase === 'during' ? n.next ?? n.tomorrow?.plan.items[0] : n.phase === 'before' ? t.plan[0]?.items[0] : null
  return {
    duties, simple: duties.length === 1 && duties[0] === 'follow',
    goal: duties.includes('drive') && next ? { title: next.title, time: next.time, query: `${spot(next.title)} ${stayOn(t, n.phase === 'before' ? 1 : n.next ? n.day : n.day + 1)?.name ?? ''}`.trim() } : null,
    open: duties.includes('scout') ? unplaced(t) : [],
  }
}
