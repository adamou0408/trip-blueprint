import type { Board, Mark, Option } from './best'
import { alertOf, CARE, unknownOf } from './cares'
import { compare, type Candidate } from './estimate'
import { PLACES_CHECKED_AT } from './places'
import type { CareSet, Range, Trip } from './types'
import { monthOf } from './wishes'
import { WISH_WORD } from './words'

const mid = (r: Range) => (r[0] + r[1]) / 2
const cost = (c: Candidate) => (c.range ? mid(c.range) : Infinity), fly = (c: Candidate) => c.place.hours?.[0] ?? 0
const misses = (c: Candidate) => c.fits.filter((f) => !f.ok).length, lights = (c: Candidate) => c.flags.filter((f) => f.state === 'yes').length
/** 硬性不行：官方橙色警示、飛太久、想要的一樣都沒有。 */
const cannot = (c: Candidate, t: Trip) => (c.tone === 'bad' ? `${alertOf(c.place.id)?.by ?? '官方'}橙色警示` : c.out ? `飛超過 ${t.maxHours} 小時` : c.match === 'none' ? c.fits[0]!.text : '')

/** 去哪裡：全部看過，只推薦一個。ids 有給，就只在這幾個裡面推薦。 */
export function whereBoard(t: Trip, set: CareSet = {}, ids?: string[]): Board {
  const all = compare(t, set).filter((c) => !ids || ids.includes(c.place.id)), ok = all.filter((c) => !cannot(c, t))
  const pool = ok.filter((c) => misses(c) === misses(ok[0]!)), top = Math.max(...pool.map((c) => c.score))
  // 一樣符合、分數差不多的，挑省錢的
  const pick = pool.filter((c) => c.score >= top - 0.5).sort((a, b) => cost(a) - cost(b) || b.score - a.score)[0]
  const order = pick ? [pick, ...all.filter((c) => c !== pick && !cannot(c, t)), ...all.filter((c) => cannot(c, t))] : all
  const blank = pick ? unknownOf(pick.place, set, { t, range: pick.range, cheapest: pick.cheapest }).filter((k) => k !== 'budget').length : 0
  return {
    topic: 'where', pick: pick?.place.id ?? '',
    options: order.map((c): Option => { const no = cannot(c, t); return { id: c.place.id, name: c.place.name, no, why: no || (c === pick ? whyThis(c, pool, t) : whyNot(c, pick!, t)), price: c.range, mins: c.place.hours && [c.place.hours[0] * 60, c.place.hours[1] * 60], known: 'estimate', marks: marksOf(c) } }),
    unknown: pick ? [!pick.range && '花費', !monthOf(t) ? '那個月的天氣和人潮' : blank > 0 && `${blank} 件要注意的事`].filter((x): x is string => !!x) : [],
  }
}
function marksOf(c: Candidate): Mark[] {
  return [
    ...c.fits.map((f): Mark => ({ text: f.text, tone: f.ok ? 'good' : 'bad', ...(f.src ? { known: 'checked', src: { title: f.text, url: f.src, checkedAt: PLACES_CHECKED_AT } } : { known: 'rule' }) })),
    ...c.flags.filter((f) => f.state !== 'unknown').slice(0, 3).map((f): Mark => ({ text: `${CARE[f.care].name}：${f.text}`, tone: 'bad', ...(f.src ? { known: 'checked', src: f.src } : { known: 'rule' }) })),
  ]
}
function whyThis(c: Candidate, pool: Candidate[], t: Trip): string {
  const have = c.fits.filter((f) => f.ok).map((f) => WISH_WORD[f.wish]), many = pool.length > 1
  return [
    have.length ? (misses(c) ? `有${have.join('、')}` : '想要的都有') : '',
    many && c.range && pool.every((x) => cost(x) >= cost(c)) ? '最省' : t.cap && c.range && t.cap >= c.range[0] ? '預算放得下' : '',
    !c.place.hours ? '不用飛' : many && pool.every((x) => fly(x) >= fly(c)) ? '飛最少' : '',
    t.days >= c.place.minDays ? `${t.days} 天夠玩` : `建議至少 ${c.place.minDays} 天`,
  ].filter(Boolean).slice(0, 3).join('，')
}
/** 每一個沒選的，只說最要緊的一個原因。 */
function whyNot(c: Candidate, pick: Candidate, t: Trip): string {
  const lack = c.fits.find((f) => !f.ok), more = pick.range && c.range ? cost(c) - cost(pick) : 0
  if (lack && misses(c) >= misses(pick)) return lack.text
  if (t.days < c.place.minDays) return `建議至少 ${c.place.minDays} 天`
  if (t.cap && c.range && t.cap < c.range[0]) return '超過預算'
  if (!c.range) return '花費還沒查到'
  if (pick.range && more > cost(pick) * 0.1) return `大約多花 ${Math.round(more / 1000) / 10} 萬`
  if (fly(c) - fly(pick) >= 1) return `多飛 ${Math.round(fly(c) - fly(pick))} 小時`
  return lights(c) > lights(pick) ? `要注意的多 ${lights(c) - lights(pick)} 件` : '差不多，看你喜歡'
}
