import { useState } from 'preact/hooks'
import { COST_NAME } from '../core/words'
import type { CostKey, Day, Item, Trip } from '../core/types'
import { Icon } from './art'
import { Breakdown } from './money'
import { act } from './store'
import { Card, guess, wan } from './ui'

const KEYS = Object.keys(COST_NAME) as CostKey[]
const typeOf = (i: Item): CostKey => (Object.keys(i.cost) as CostKey[]).find((k) => i.cost[k]) ?? ({ food: 'food', move: 'move', stay: 'stay', main: 'ticket' } as Record<string, CostKey>)[guess(i.title)] ?? 'other'
const md = (start: string, n: number) => { if (!start) return ''; const d = new Date(`${start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}` }

function Row({ trip, day, i, edit }: { trip: Trip; day: Day; i: Item; edit: boolean }) {
  const k = typeOf(i), sum = Object.values(i.cost).reduce((a, b) => a + (b ?? 0), 0)
  const up = (x: object) => act('item.update', { id: i.id, ...x })
  return <tr>
    <th scope="row"><input aria-label="做什麼" disabled={!edit} maxLength={60} value={i.title} onChange={(e) => { const v = e.currentTarget.value.trim(); if (!v || !up({ title: v })) e.currentTarget.value = i.title }} /></th>
    <td><input type="time" aria-label={`${i.title}幾點`} disabled={!edit} value={i.time} onChange={(e) => e.currentTarget.value && up({ time: e.currentTarget.value })} /></td>
    <td><select aria-label={`${i.title}排在哪天`} disabled={!edit} value={day.id} onChange={(e) => act('item.move', { id: i.id, day: e.currentTarget.value })}>{trip.plan.map((d, n) => <option key={d.id} value={d.id}>第 {n + 1} 天</option>)}</select></td>
    <td><select aria-label={`${i.title}哪一類`} disabled={!edit} value={k} onChange={(e) => up({ cost: { [e.currentTarget.value]: sum } })}>{KEYS.map((x) => <option key={x} value={x}>{COST_NAME[x]}</option>)}</select></td>
    <td><input type="number" inputMode="numeric" min={0} aria-label={`${i.title}多少錢`} placeholder="—" disabled={!edit} value={sum || ''} onChange={(e) => up({ cost: e.currentTarget.value === '' ? {} : { [k]: +e.currentTarget.value } })} /></td>
    <td><button role="checkbox" aria-label={`${i.title}已訂`} aria-checked={i.fixed} disabled={!edit} onClick={() => up({ fixed: !i.fixed })}>{i.fixed && <Icon n="check" size={18} />}</button></td>
    <td><input class="long" aria-label={`${i.title}備案`} placeholder="—" disabled={!edit} maxLength={200} value={i.backup} onChange={(e) => up({ backup: e.currentTarget.value.trim() })} /></td>
    {edit && <td><button aria-label={`拿掉${i.title}`} onClick={() => act('item.remove', { id: i.id })}><Icon n="trash" size={18} /></button></td>}
  </tr>
}
function Days({ trip, edit }: { trip: Trip; edit: boolean }) {
  const [only, setOnly] = useState<'all' | CostKey>('all')
  if (!trip.plan.length) return <p class="hint">排好每天行程，這裡就會變成一張表。{edit && trip.stops.length > 0 && <button class="primary wide" onClick={() => act('plan.scaffold')}><Icon n="daily" />先幫我排一版</button>}</p>
  const width = edit ? 8 : 7
  return <>
    <div class="chips filter"><button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>全部</button>{KEYS.filter((k) => trip.plan.some((d) => d.items.some((i) => typeOf(i) === k))).map((k) => <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)}>{COST_NAME[k]}</button>)}</div>
    <div class="sheet" tabIndex={0} role="region" aria-label="行程表格，可以左右滑"><table><thead><tr><th scope="col">做什麼</th><th scope="col">時間</th><th scope="col">哪天</th><th scope="col">類別</th><th scope="col">金額</th><th scope="col">已訂</th><th scope="col">備案</th>{edit && <th scope="col"><span class="sr">拿掉</span></th>}</tr></thead>
      {trip.plan.map((d, n) => { const items = d.items.filter((i) => only === 'all' || typeOf(i) === only), sum = items.reduce((a, i) => a + Object.values(i.cost).reduce((x, y) => x + (y ?? 0), 0), 0)
        return items.length || only === 'all' ? <tbody key={d.id} class={d.kind}><tr class="day"><th scope="rowgroup" colSpan={width}><span><b>{n + 1}</b>{d.title}<small>{[md(trip.start, n), sum && `${wan(sum)} 元`].filter(Boolean).join('，')}</small></span></th></tr>{items.map((i) => <Row key={i.id} trip={trip} day={d} i={i} edit={edit} />)}
          {edit && only === 'all' && <tr class="new"><td colSpan={width}><button onClick={() => act('item.add', { day: d.id, time: d.items.at(-1)?.time ?? '09:00', title: '新的一件事' })}><Icon n="plus" size={18} />加一列</button></td></tr>}</tbody> : null })}</table></div>
  </>
}
function Spots({ trip, edit }: { trip: Trip; edit: boolean }) {
  const dayOf = (name: string) => trip.plan.findIndex((d) => d.title.includes(name) || d.items.some((i) => i.title.includes(name)))
  if (!trip.spots.length) return <p class="hint">還沒有想去的地方。</p>
  return <div class="sheet" tabIndex={0} role="region" aria-label="景點表格，可以左右滑"><table><thead><tr><th scope="col">名稱</th><th scope="col">排在</th><th scope="col">重要</th><th scope="col">種類</th><th scope="col">雨天</th><th scope="col">備註</th></tr></thead><tbody>{trip.spots.map((s) => { const n = dayOf(s.name); return <tr key={s.id}><th scope="row"><span>{s.name}</span></th><td>{n < 0 ? <em class="mid">還沒排</em> : `第 ${n + 1} 天`}</td>
    <td><select aria-label={`${s.name}多重要`} disabled={!edit} value={s.kind} onChange={(e) => act('spot.update', { id: s.id, kind: e.currentTarget.value })}><option value="must">必去</option><option value="maybe">備選</option></select></td><td>{s.type === 'food' ? '餐廳' : '景點'}</td>
    <td><button role="checkbox" aria-label={`${s.name}下雨也能去`} aria-checked={s.rain} disabled={!edit} onClick={() => act('spot.update', { id: s.id, rain: !s.rain })}>{s.rain && <Icon n="check" size={18} />}</button></td>
    <td><input class="long" aria-label={`${s.name}備註`} placeholder="—" maxLength={200} disabled={!edit} value={s.note} onChange={(e) => act('spot.update', { id: s.id, note: e.currentTarget.value.trim() })} /></td></tr> })}</tbody></table></div>
}
/** 同一份行程換成表格看：每一格都能直接改，改的是同一份資料。 */
export function Table({ trip, edit }: { trip: Trip; edit: boolean }) {
  const [tab, setTab] = useState<'days' | 'spots' | 'cost'>('days')
  return <Card cls="tablecard"><div class="seg">{([['days', '行程'], ['spots', '景點'], ['cost', '花費']] as const).map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>
    {tab === 'days' ? <Days trip={trip} edit={edit} /> : tab === 'spots' ? <Spots trip={trip} edit={edit} /> : <Breakdown trip={trip} edit={edit} />}</Card>
}
