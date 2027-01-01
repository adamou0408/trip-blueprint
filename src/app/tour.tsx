import { artFor, type Glance } from '../core/glance'
import { placeOf } from '../core/places'
import { MAP_H, MAP_W, routeMap } from '../core/routemap'
import type { Shared } from '../core/share'
import { Icon } from './art'
import { SpotArt } from './spot'
import { span } from './ui'
import { LAND } from './worldmap'

/** 亮點：三張圖，一眼看出這趟在玩什麼。 */
export function Best({ x, best }: { x: Shared; best: Glance['best'] }) {
  if (!best.length) return null
  return <div class="best shine">{best.map((b) => <figure key={b.name}><SpotArt art={artFor(b.name, undefined, b.day && !x.plan[b.day - 1]!.title.includes('、') ? x.plan[b.day - 1]!.title : '')} place={placeOf(b.place).scene} /><figcaption>{b.name}{b.day && <small>第 {b.day} 天</small>}</figcaption></figure>)}</div>
}
/** 適合誰、花多少、累不累。 */
export function Fit({ x, g }: { x: Shared; g: Glance }) {
  const who = (['elder', 'adult', 'kid'] as const).flatMap((a) => Array<typeof a>(x.party[a]).fill(a)), n = who.length, days = Math.max(1, x.plan.length)
  const each = x.cost && n ? [x.cost[0] / n, x.cost[1] / n] as [number, number] : null, near = (v: number) => Math.round(v / 100) * 100
  return <ul class="fit">
    <li><div class="crew" aria-hidden="true">{n > 5 ? (['elder', 'adult', 'kid'] as const).filter((a) => x.party[a]).map((a) => <span key={a}><i class={a}><Icon n={a} size={24} /></i><b>{x.party[a]}</b></span>) : who.map((a, i) => <i key={i} class={a}><Icon n={a} size={24} /></i>)}</div><b>{g.fit.map((f) => f.text).join('、')}</b><small>{n} 個人去</small></li>
    <li><Icon n="coin" size={34} /><b>{each ? span(each) : '花費沒有寫'}</b>{each && <><small>元，每人</small><small>一天約 {span([near(each[0] / days), near(each[1] / days)])}</small></>}</li>
    <li class="whole"><div class="beat" role="img" aria-label={g.paceWhy}>{x.plan.map((d, i) => <i key={i} class={d.kind}><Icon n={d.kind} size={16} /></i>)}</div><b>{['', '步調輕鬆', '步調剛好', '排得很滿'][g.pace]}</b><small>{g.paceWhy}</small></li>
  </ul>
}
/** 路線圖：真的海岸線，一站一站連起來。線只是順序，不是實際走的路。 */
export function RouteCard({ x }: { x: Shared }) {
  const m = routeMap(x.stops)
  if (!m) return null
  const a = m.home, b = m.dots[0]
  return <section class="tour"><h2>怎麼走</h2><div class="card">
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label={`路線：${x.stops.map((s) => `${s.name} ${s.nights} 晚`).join('，')}`}>
      <rect width={MAP_W} height={MAP_H} class="sea" /><path d={LAND[m.base]} transform={m.transform} class="land" />
      {a && b && <><path d={`M${a.join(' ')}Q${(a[0] + b.x) / 2} ${Math.min(a[1], b.y) - 34} ${b.x} ${b.y}`} class="fly" /><circle cx={a[0]} cy={a[1]} r="6" class="from" /><text x={a[0] + 12} y={a[1] + 6}>台灣</text></>}
      {m.legs.map(([p, q], i) => <path key={i} d={`M${p.join(' ')}L${q.join(' ')}`} class="way" />)}
      {m.dots.map((d) => <g key={d.name}><rect x={d.x - 7 - d.n.length * 5} y={d.y - 13} width={14 + d.n.length * 10} height="26" rx="13" class="no" /><text x={d.x} y={d.y + 5.5} class="num-t">{d.n}</text><text x={d.x + (d.left ? -1 : 1) * (13 + d.n.length * 5)} y={d.ty + 6} text-anchor={d.left ? 'end' : 'start'}>{d.name}</text></g>)}
      {m.area && <text x={MAP_W / 2 + 46} y={MAP_H / 2 + 6}>{m.area}</text>}
    </svg>
    <ol>{x.stops.map((s, i) => <li key={i}><i>{i + 1}</i><b>{s.name}</b><small>{s.nights} 晚</small></li>)}</ol>
  </div></section>
}
