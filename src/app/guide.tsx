import { useState } from 'preact/hooks'
import type { Node } from '../core/overview'
import type { StationId, Trip } from '../core/types'
import { Icon } from './art'
import { query } from './store'

const ICON: Record<Node['id'], string> = { where: 'pick', who: 'needs', days: 'daily', hopes: 'heart', cost: 'coin', missing: 'alert', talks: 'chat', steps: 'route', changes: 'log' }
interface P { trip: Trip; go: (s: StationId) => void; people: () => void; log: () => void; cost: preact.ComponentChildren }
/** 旅遊導圖：現在怎麼樣，不是要做的事；要做的在七步那一排。點一個看細節，也能全部攤開。 */
export function Guide({ trip, go, people, log, cost }: P) {
  const [open, setOpen] = useState<Node['id'] | 'all' | null>(null)
  const nodes = query<Node[]>(trip, 'trip.overview').filter((n) => n.id !== 'steps')
  const detail = (n: Node) => {
    const jump = n.id === 'who' || n.id === 'talks' ? people : n.id === 'changes' ? log : n.go ? () => go(n.go!) : null
    return <section key={n.id} class="branch"><h3><Icon n={ICON[n.id]} size={20} />{n.title}<b>{n.value}</b></h3>
      {n.id === 'cost' ? cost : n.id === 'days' && trip.plan.length ? <div class="strip">{trip.plan.map((d, i) => <span key={d.id} class={d.kind}><b>{i + 1}</b><Icon n={d.kind} size={18} /><small>{d.title}</small></span>)}</div>
        : n.lines.length ? <ul>{n.lines.map((l, i) => <li key={i} class={l.tone}>{l.text}</li>)}</ul> : n.note && <p class="hint">{n.note}</p>}
      {jump && <button onClick={jump}>{n.id === 'changes' ? '看全部' : n.tone === 'ok' ? '去看看' : '去處理'}<Icon n="next" size={18} /></button>}</section>
  }
  return <section class="card guide" aria-label="旅遊導圖">
    <h2 class="row"><span><Icon n="map" />目前狀況</span><button class="text" aria-pressed={open === 'all'} onClick={() => setOpen(open === 'all' ? null : 'all')}>{open === 'all' ? '收起來' : '全部攤開'}</button></h2>
    <p class="hint">照你做的自動更新，不用另外填</p>
    <div class="tree">{nodes.map((n) => <button key={n.id} class={n.tone} aria-expanded={open === n.id || open === 'all'} onClick={() => setOpen(open === n.id ? null : n.id)}><small><Icon n={ICON[n.id]} size={18} />{n.title}</small><b>{n.value}</b><span>{n.note}</span></button>)}</div>
    {open && nodes.filter((n) => open === 'all' || n.id === open).map(detail)}
  </section>
}
