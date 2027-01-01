import { useState } from 'preact/hooks'
import type { Mine } from '../core/duty'
import { addDays, type Now, type Weather } from '../core/road'
import type { Item, Trip } from '../core/types'
import { Icon } from './art'
import { act, clock, query, setClock, toast } from './store'
import { Card, driveLink, Fold, guess, mapsLink } from './ui'

const SKY: Record<Weather['kind'], [string, string]> = { sun: ['sun', '晴'], cloud: ['cloud', '多雲'], rain: ['umbrella', '會下雨'] }
const WeatherChip = ({ trip, day }: { trip: Trip; day: number }) => { const [i, t] = SKY[query<Weather>(trip, 'trip.weather', { day }).kind]; return <span class="sky"><Icon n={i} size={20} />{t}<small>模擬</small></span> }
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
/** 帶了什麼只是隨手點，不用留紀錄。 */
const packed = new Set<string>()
const when = (m: number, time: string) => (m < 0 ? <><b>{time}</b> 就該開始了</> : m < 90 ? <><b>{m}</b> 分鐘後</> : <><b>{time}</b> 開始</>)

/** 開車的人：要開去哪、停哪裡。車程由地圖算，這裡不猜。 */
export const Drive = ({ goal }: { goal: NonNullable<Mine['goal']> }) => <>
  <a class="btn primary wide big" href={driveLink(goal.query)} target="_blank" rel="noreferrer"><Icon n="map" size={28} />導航</a>
  <a class="btn wide" href={mapsLink(`停車場 ${goal.query}`)} target="_blank" rel="noreferrer"><b class="p">P</b>找停車場</a>
</>
function NextCard({ trip, i, minutes, mine }: { trip: Trip; i: Item; minutes: number; mine?: Mine }) {
  const [, tick] = useState(0)
  const kind = guess(i.title)
  return <section class="card nextup">
    <div class="what"><span class={`pic ${kind}`}><Icon n={kind} size={44} /></span><div><h2>{i.title}</h2><p class="left">{when(minutes, i.time)}</p></div></div>
    {i.onDay.length > 0 && <div class="carry">{i.onDay.map((x) => { const k = `${i.id}${x}`, on = packed.has(k); return <button key={x} role="checkbox" aria-checked={on} class={on ? 'on' : ''} onClick={() => { if (on) packed.delete(k); else packed.add(k); tick((n) => n + 1) }}><Icon n={on ? 'check' : 'bag'} size={26} />{x}</button> })}</div>}
    {mine?.goal && <Drive goal={mine.goal} />}
    <button class={`wide ${mine?.goal ? 'then-done' : 'primary big'}`} onClick={() => act('item.mark', { id: i.id, state: 'done' })}><Icon n="check" size={28} />做完了</button>
    {!mine?.simple && <div class="tools"><a href={mapsLink(`${i.title} ${trip.stops[0]?.name ?? ''}`)} target="_blank" rel="noreferrer"><Icon n="map" />怎麼去</a>
      {i.backup && !i.fixed && <button onClick={() => act('item.useBackup', { id: i.id })}><Icon n="umbrella" />改去{i.backup.slice(0, 10)}</button>}
      <button onClick={() => act('item.mark', { id: i.id, state: 'skip' })}>跳過</button></div>}
  </section>
}
function Tonight({ trip, n, edit }: { trip: Trip; n: Now; edit: boolean }) {
  const t = n.tomorrow!
  const rain = query<Weather>(trip, 'trip.weather', { day: t.day }).kind === 'rain'
  const swap = rain ? t.plan.items.filter((i) => i.backup && !i.fixed) : []
  return <Card title={`明天：${t.plan.title}`} icon="rest">
    <WeatherChip trip={trip} day={t.day} />
    <ol class="brief">{t.plan.items.slice(0, 5).map((i) => <li key={i.id}><time>{i.time}</time>{i.title}</li>)}</ol>
    {edit && swap.map((i) => <button key={i.id} class="wide" onClick={() => act('item.useBackup', { id: i.id })}><Icon n="umbrella" />{i.title}改成{i.backup.slice(0, 14)}</button>)}
    <button class="primary wide big" onClick={() => { const c = clock(trip); if (c.pretend) setClock(trip, t.day, 0); else toast('晚安，明天見') }}><Icon n="check" size={28} />明天就這樣</button>
  </Card>
}
/** 旅途中只看一件事：現在該做什麼。 */
export function Road({ trip, edit, share, mine }: { trip: Trip; edit: boolean; share: () => void; mine?: Mine }) {
  const c = clock(trip)
  const n = query<Now>(trip, 'trip.now', { at: c.at })
  if (n.phase === 'unset') return <Card title="還不能出發" icon="trip"><p class="hint">先選出發日，排好每天行程，這裡就會告訴你下一件事。</p></Card>
  const ring = n.next && <div class="notice"><span class={`pic ${guess(n.next.title)}`}><Icon n={guess(n.next.title)} size={26} /></span><div><b>{n.next.title}</b><p>{n.next.time}{n.next.onDay[0] ? `，記得${n.next.onDay[0]}` : ''}</p></div><small>現在</small></div>
  return <>
    {n.phase === 'before' && <Card cls="count"><p>再 <b>{n.toGo}</b> 天出發</p><button class="primary wide big" onClick={() => setClock(trip, 1)}><Icon n="trip" size={28} />先走一遍看看</button></Card>}
    {n.phase === 'after' && <Card cls="count"><p><b>走完了</b></p><button class="primary wide big" onClick={share}><Icon n="review" size={28} />分享給別人</button></Card>}
    {n.phase === 'during' && <>
      <div class="today"><div><small>{md(addDays(trip.start, n.day - 1))}，第 {n.day} 天</small><h1>{n.today!.title}</h1></div><WeatherChip trip={trip} day={n.day} /></div>
      {n.next ? <NextCard key={n.next.id} trip={trip} i={n.next} minutes={n.minutes!} mine={mine} /> : n.tomorrow ? <Tonight trip={trip} n={n} edit={edit} /> : <Card cls="count"><p><b>平安到家</b></p><button class="primary wide big" onClick={share}><Icon n="review" size={28} />分享給別人</button></Card>}
      {n.then && <p class="then">等一下 <time>{n.then.time}</time> <b>{n.then.title}</b></p>}
      <Fold title="今天全部" icon="daily"><ol class="brief">{n.today!.items.map((i) => { const p = trip.progress[i.id]; return <li key={i.id} class={p ? 'past' : ''}><time>{i.time}</time><span>{i.title}{p?.skip && '（跳過）'}</span>{p && <button aria-label={`${i.title}還沒做`} onClick={() => act('item.mark', { id: i.id, state: 'open' })}><Icon n="undo" size={18} /></button>}</li> })}</ol></Fold>
      {ring && <Fold title="手機會這樣提醒" icon="bell"><div class="lock"><b>{c.at.slice(11, 16)}</b>{ring}</div><p class="fine">示意，還沒接上真的通知。</p></Fold>}
    </>}
    {c.pretend && n.phase === 'during' && <div class="pretend"><span>假裝現在是</span><button aria-label="前一天" disabled={n.day <= 1} onClick={() => setClock(trip, n.day - 1)}><Icon n="back" size={18} /></button><b>第 {n.day} 天 {c.at.slice(11, 16)}</b><button aria-label="後一天" disabled={n.day >= trip.plan.length} onClick={() => setClock(trip, n.day + 1)}><Icon n="next" size={18} /></button><button onClick={() => setClock(trip, null)}>停止</button></div>}
  </>
}
