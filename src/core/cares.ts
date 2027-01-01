import type { Place } from './places'
import type { Care, Range } from './types'

/** 在意的事。符合的地方亮黃燈；沒勾的照樣看得到，只是不提醒。 */
export const CARE: Record<Care, { name: string; icon: string }> = {
  money: { name: '花費高', icon: 'coin' }, move: { name: '交通不方便', icon: 'move' }, family: { name: '長輩小孩會累', icon: 'elder' }, days: { name: '天數太趕', icon: 'daily' },
  safety: { name: '安全提醒', icon: 'shield' }, visa: { name: '要先辦手續', icon: 'pass' }, long: { name: '飛很久', icon: 'plane' },
}
/** 預設先替 Amber 想的：省錢、好移動、全家走得動、不趕。是草稿，等 Amber 確認。 */
export const CARE_DEFAULT: Care[] = ['money', 'move', 'family', 'days', 'safety']
export interface Flag { care: Care; text: string }
interface Case { days: number; family: boolean; cap: number | null; range: Range | null; cheapest: number }

const RULE: Record<Care, (p: Place, c: Case) => string | null> = {
  money: (_p, { cap, range, cheapest }) => (!range ? null : cap ? (range[0] > cap ? '最低也超過預算' : range[1] > cap ? '可能超過預算' : null) : range[0] > cheapest * 2 ? '比最省的國家貴兩倍以上' : null),
  move: (p) => (p.ease < 3 ? p.easeNote : null),
  family: (p, { family }) => (family && p.far ? p.far : null),
  days: (p, { days }) => (days < p.minDays ? `建議至少 ${p.minDays} 天` : null),
  safety: (p) => (p.safety === 'yellow' ? `警示${p.safetyNote}` : null),
  visa: (p) => (p.entry === 'apply' ? p.entryNote : null),
  long: (p) => (p.hours && p.hours[1] >= 8 ? `飛 ${p.hours[0]} 小時以上` : null),
}
export const flagsOf = (p: Place, cares: Care[], c: Case): Flag[] => cares.flatMap((care) => { const text = RULE[care](p, c); return text ? [{ care, text }] : [] })
