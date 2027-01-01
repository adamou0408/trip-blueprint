import type { budget } from '../core/status'
import { COST_CHAR, COST_NAME } from '../core/words'
import type { Parts } from '../core/estimate'
import type { CostKey, Range, Trip } from '../core/types'
import { Icon } from './art'
import { act, query } from './store'
import { Bar, COST_COLOR, span, wan } from './ui'

const KEYS = Object.keys(COST_NAME) as CostKey[]
const LEVEL = { estimate: ['估計', 'mid'], checked: ['已查價', 'ok'], booked: ['已訂', 'ok'], actual: ['實際', 'ok'] } as const
const head = (r: Range): Range => [Math.round(r[0] / 100) * 100, Math.round(r[1] / 100) * 100]
/** 食衣住行一條看完：每一段多長就是花多少。 */
export function Split({ parts }: { parts: Parts }) {
  const mid = (k: CostKey) => (parts[k] ? (parts[k]![0] + parts[k]![1]) / 2 : 0), all = KEYS.reduce((n, k) => n + mid(k), 0) || 1
  const show = KEYS.filter((k) => mid(k) > 0)
  return <div class="split"><div>{show.map((k) => <i key={k} style={{ flex: mid(k) / all, background: COST_COLOR[k] }} />)}</div><ul>{show.map((k) => <li key={k}><b style={{ background: COST_COLOR[k] }}>{COST_CHAR[k]}</b><span>{COST_NAME[k]}<small>{span(parts[k]!)}</small></span></li>)}</ul></div>
}
/** 一類一類攤開：大人小孩每人多少、小孩怎麼算、是估計還是查過的。 */
export function Breakdown({ trip, edit }: { trip: Trip; edit: boolean }) {
  const b = query<ReturnType<typeof budget>>(trip, 'trip.budget')
  const kids = trip.members.filter((m) => m.age === 'kid').length
  const max = Math.max(1, ...b.parts.map((p) => p.line?.range[1] ?? 0))
  const total = (who: 'adult' | 'kid') => b.parts.reduce<Range>((a, p) => (p[who] ? [a[0] + p[who]![0], a[1] + p[who]![1]] : a), [0, 0])
  if (!b.range[1]) return <p class="hint">選好地方就會估</p>
  return <div class="breakdown">
    <div class="heads"><p><small>大人每人</small><b>{span(head(total('adult')))}</b></p>{kids > 0 && <p><small>小孩每人</small><b>{total('kid')[1] ? span(head(total('kid'))) : '不算'}</b></p>}</div>
    {b.parts.map((p) => <details key={p.key} class="part" style={{ '--c': COST_COLOR[p.key] }}><summary><b class="char">{COST_CHAR[p.key]}</b><span>{COST_NAME[p.key]}{p.line ? <em class={LEVEL[p.line.status][1]}>{LEVEL[p.line.status][0]}</em> : null}{p.line && <Bar r={p.line.range} max={max} color={COST_COLOR[p.key]} />}</span><strong>{p.line ? span(p.line.range) : '先不估'}</strong></summary>
      {p.line && p.adult ? <p>大人每人 {span(head(p.adult))} 元{kids > 0 && (p.share ? `，小孩每人 ${span(head(p.kid!))} 元` : '，小孩不算')}</p> : <p>沒有資料，不猜。{p.key === 'wear' && '要買外套或雪衣，就自己填。'}</p>}
      {p.planned > 0 && <p>行程裡排出 {wan(p.planned)} 元</p>}
      {kids > 0 && <div class="kid"><span>小孩算</span><div class="seg" role="group" aria-label={`小孩的${COST_NAME[p.key]}怎麼算`}>{([[0, '不算'], [0.6, '六成'], [1, '和大人一樣']] as const).map(([n, t]) => <button key={n} disabled={!edit} aria-pressed={p.share === n} onClick={() => act('cost.kid', { key: p.key, share: n })}>{t}</button>)}</div>{edit && trip.kidShare[p.key] !== undefined && <button class="text reset" aria-label="小孩的算法回到預設" onClick={() => act('cost.kid', { key: p.key, share: null })}><Icon n="undo" size={18} /></button>}</div>}
    </details>)}
    {kids > 0 && <p class="fine">小孩先假設：機票和大人一樣，其他算六成。實際看年齡和店家，查到就改。</p>}
  </div>
}
