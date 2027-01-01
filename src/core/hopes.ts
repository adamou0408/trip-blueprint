import { PLACES } from './places'
import type { Hope, Trip } from './types'

export const LEVEL_NAME = { must: '一定要', want: '想要', ref: '參考' } as const

/** 一段文字裡的第一個網址；只收 http 和 https。 */
export function urlIn(text: string): string {
  const m = text.match(/https?:\/\/[^\s<>"'，。、；！？（）「」]+/i)?.[0]
  try { return m ? new URL(m).href : '' } catch { return '' }
}
/** 沒有 AI 時，把一句話或貼上的行程切成可以點選的名字。 */
export function hints(h: Hope): string[] {
  const parts = h.text.replace(/https?:\/\/\S+/gi, '\n').split(/[\n、，,。；;→>＞|]+/)
    .map((s) => s.replace(/^\s*(?:[-*•·]|\d{1,2}[.)、:：](?!\d)|day\s*\d+[:：]?|第.{1,3}天[:：]?)\s*/i, '').trim())
  return [...new Set(parts)].filter((s) => s && s.length <= 60).slice(0, 20)
}
export const placesIn = (h: Hope) => PLACES.filter((p) => h.text.includes(p.name))

const inPlan = (t: Trip, name: string) => t.plan.some((d) => d.title.includes(name) || d.items.some((i) => i.title.includes(name)))
/** placed 已排進行程；picked 已列入景點；open 還沒處理 */
export function hopeState(t: Trip, h: Hope): 'placed' | 'picked' | 'open' {
  if (h.done) return 'placed'
  const names = t.spots.filter((s) => s.from === h.id).map((s) => s.name)
  if (names.length) return (h.level === 'must' ? names.every((n) => inPlan(t, n)) : names.some((n) => inPlan(t, n))) ? 'placed' : 'picked'
  const own = h.url || h.shot ? '' : h.text
  return own && own.length <= 60 && inPlan(t, own) ? 'placed' : 'open'
}
export const hopeTitle = (h: Hope) => (h.text.replace(/https?:\/\/\S+/gi, '').split('\n').map((s) => s.trim()).find((s) => s && !/^(?:day\s*\d+|第.{1,3}天)[:：]?$/i.test(s)) ?? '').slice(0, 30) || (h.url ? new URL(h.url).hostname.replace(/^www\./, '') : '一張截圖')
export const mustLeft = (t: Trip) => t.hopes.filter((h) => h.level === 'must' && hopeState(t, h) !== 'placed')
export const hopeList = (t: Trip) => t.hopes.map((h) => ({ ...h, state: hopeState(t, h) }))

/** 還沒排進某一天的名字，重要的在前。 */
export function unplaced(t: Trip): { name: string; must: boolean }[] {
  const out = new Map<string, boolean>()
  for (const s of t.spots) if (!inPlan(t, s.name)) out.set(s.name, s.kind === 'must')
  for (const h of t.hopes) {
    if (h.level === 'ref' || h.url || h.shot || h.text.length > 60 || hopeState(t, h) !== 'open') continue
    out.set(h.text, h.level === 'must')
  }
  return [...out].map(([name, must]) => ({ name, must })).sort((a, b) => +b.must - +a.must)
}
