import { useState } from 'preact/hooks'
import { DUTY, type Mine } from '../core/duty'
import { addDays, type Now } from '../core/road'
import type { hopeList } from '../core/hopes'
import { placeOf } from '../core/places'
import type { Duty, Member, Trip } from '../core/types'
import { Icon, Scene } from './art'
import { Drive, Road } from './road'
import { act, clock, inviteLink, isLinked, lookOf, query, setAs, toast } from './store'
import { AddLine, Card, Fold, guess, mapsLink } from './ui'

const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
function stateOf(t: Trip, m: Member): [string, string] {
  const r = t.replies[m.id]
  if (r) return r.stale ? ['改過，要再看', 'mid'] : r.ok ? ['可以', 'ok'] : ['想調整', 'bad']
  return t.invited[m.id] ? ['等回覆', 'mid'] : ['還沒邀請', '']
}
/** 選分工：只影響先看到什麼。 */
function Duties({ m }: { m: Member }) {
  const on = m.duties ?? []
  return <div class="duties" role="group" aria-label={`${m.name}的分工`}>{(Object.keys(DUTY) as Duty[]).filter((d) => d !== 'drive' || m.age !== 'kid').map((d) => <button key={d} aria-pressed={on.includes(d)} onClick={() => act('member.duty', { member: m.id, duties: on.includes(d) ? on.filter((x) => x !== d) : [...on, d] })}><Icon n={DUTY[d].icon} size={22} />{DUTY[d].name}</button>)}</div>
}
/** 規劃者看大家回覆了沒。 */
export function People({ trip, edit }: { trip: Trip; edit: boolean }) {
  const [me, ...rest] = trip.members
  const first = rest.find((m) => !trip.invited[m.id])
  const real = isLinked(trip)
  return <>
    <Card title={rest.length ? '一起去的人' : '只有你一個人'} icon="needs">
      {rest.map((m) => { const [word, tone] = stateOf(trip, m); return <div class="person" key={m.id}><span class="face"><Icon n={m.age} size={30} /></span><b>{m.name}</b><em class={tone}>{word}</em><Duties m={m} />
        {real ? trip.invited[m.id] ? <div class="pair"><button onClick={() => void inviteLink(trip, m.id)}><Icon n="link" />再傳一次</button><button onClick={() => { if (act('member.uninvite', { member: m.id })) toast(`${m.name}的連結打不開了`) }}>收回</button></div>
          : <button class={m === first ? 'primary' : ''} onClick={() => void inviteLink(trip, m.id)}><Icon n="link" />邀請</button>
        : trip.invited[m.id] ? <button onClick={() => setAs(m.id)}><Icon n="phone" />用他的手機看</button> : <button class={m === first ? 'primary' : ''} onClick={() => { if (act('member.invite', { member: m.id })) toast(`邀請${m.name}（模擬，沒有真的傳出去）`) }}><Icon n="trip" />邀請</button>}</div> })}
      {!rest.length && <p class="hint">在「挑國家」加上一起去的人。</p>}
      {me && rest.length > 0 && <p class="fine">{real ? '拿到連結的人就能用這個身分看和回覆，只傳給本人。' : '這趟只存在這支手機，先切換身分試試。存到雲端的旅行才有真的連結。'}</p>}
    </Card>
    <Proposals trip={trip} edit={edit} />
  </>
}
export function Proposals({ trip, edit }: { trip: Trip; edit: boolean }) {
  if (!trip.proposals.length) return null
  return <Card title="大家的提議" icon="chat">{trip.proposals.map((p) => <div class="due" key={p.id}><span>{p.text}<small>{p.by}{p.status === 'accepted' ? '，已採用' : p.status === 'declined' ? '，不採用' : ''}</small></span>{edit && p.status === 'open' && <><button aria-label="採用" onClick={() => act('proposal.answer', { id: p.id, accept: true })}><Icon n="check" /></button><button aria-label="不採用" onClick={() => act('proposal.answer', { id: p.id, accept: false })}><Icon n="close" /></button></>}</div>)}</Card>
}
/** 一天一格，點了看那天做什麼。分享頁也用同一個。 */
export function DayTiles({ plan, start = '' }: { plan: { kind: string; title: string; items: { time: string; title: string }[] }[]; start?: string }) {
  const [at, setAt] = useState<number | null>(null)
  const d = at === null ? null : plan[at]
  return <>
    <div class="daytiles">{plan.map((x, n) => <button key={n} class={x.kind} aria-pressed={at === n} onClick={() => setAt(at === n ? null : n)}><i>{n + 1}</i><Icon n={x.kind} size={30} /><b>{x.title}</b>{start && <small>{md(addDays(start, n))}</small>}</button>)}</div>
    {d && <ol class="brief card">{d.items.map((i, n) => <li key={n}><time>{i.time}</time><Icon n={guess(i.title)} size={20} /><span>{i.title}</span></li>)}</ol>}
  </>
}
/** 家人打開連結看到的：一眼看懂，只要回答一件事。 */
export function Family({ trip, me }: { trip: Trip; me: Member }) {
  const [talk, setTalk] = useState(false)
  const r = trip.replies[me.id]
  const wishes = query<ReturnType<typeof hopeList>>(trip, 'hope.list').filter((h) => h.by === me.name)
  const n = query<Now>(trip, 'trip.now', { at: clock(trip).at })
  const mine = query<Mine>(trip, 'trip.mine', { member: me.id, at: clock(trip).at })
  const scout = mine.open.length > 0 && <Card title="還沒排進去的" icon={DUTY.scout.icon}><div class="chips">{mine.open.map((o) => <a class="tag" key={o.name} href={mapsLink(`${o.name} ${trip.stops[0]?.name ?? ''}`)} target="_blank" rel="noreferrer">{o.must && <Icon n="main" size={16} />}{o.name}<Icon n="map" size={16} /></a>)}</div></Card>
  if (n.phase === 'during') return <><Road trip={trip} edit={false} share={() => {}} mine={mine} />{scout}</>
  const say = (text: string) => { const ok = act('proposal.add', { text }) && act('trip.reply', { ok: false }); if (ok) setTalk(false); return ok }
  const voting = !trip.stops.length && trip.shortlist.length > 0
  return <>
    <header class="hero tall"><Scene kind={placeOf(trip.stops[0]?.place ?? 'taiwan').scene} seed={`f${trip.id}`} look={lookOf(trip)} /><div><h1>{trip.name}</h1><p>{trip.start ? `${md(trip.start)} 到 ${md(addDays(trip.start, trip.days - 1))}，` : ''}{trip.days} 天，{trip.members.length} 人</p></div></header>
    {voting ? <Card title="想去哪一個？" icon="vote"><div class="three pics">{trip.shortlist.map((id) => <button key={id} aria-pressed={trip.votes[me.id] === id} onClick={() => act('place.vote', { member: me.id, place: id })}><Scene kind={placeOf(id).scene} seed={`v${id}`} /><span>{placeOf(id).name}</span></button>)}</div></Card>
      : trip.plan.length ? <>
        <DayTiles plan={trip.plan} start={trip.start} />
        {r && !r.stale ? <p class="finished"><Icon n={r.ok ? 'check' : 'chat'} size={28} />{r.ok ? '你說可以' : '等規劃者調整'}</p>
          : <div class="answer">{r?.stale && <p class="hint">行程改過，請再看一次</p>}<button class="primary wide big" onClick={() => act('trip.reply', { ok: true })}><Icon n="check" size={28} />可以，就這樣</button><button class="wide" onClick={() => setTalk(true)}><Icon n="chat" />想調整</button></div>}
      </> : <Card icon="clock" title="還在規劃"><p class="hint">排好會請你看。先說想做什麼吧。</p></Card>}
    {talk && mine.simple ? <Card title="哪一個比較像？" icon="chat"><div class="two"><button onClick={() => say('走慢一點')}><Icon n="easy" size={30} />走慢一點</button><button onClick={() => say('少去幾個地方')}><Icon n="rest" size={30} />少去幾個</button></div></Card> : talk && <Card title="想怎麼調整？" icon="chat"><AddLine label="提議" placeholder="走慢一點、想多住一晚" onAdd={say} /></Card>}
    {mine.goal && <Fold title={`出發先開到：${mine.goal.title}`} icon={DUTY.drive.icon}><Drive goal={mine.goal} /></Fold>}
    {scout}
    {!mine.simple && <Card title="想做什麼？" icon="heart">{wishes.length > 0 && <div class="chips">{wishes.map((h) => <span class="tag" key={h.id}>{h.text}{h.state === 'placed' && <Icon n="check" size={16} />}</span>)}</div>}<AddLine label="許願" placeholder="想吃冰" onAdd={(text) => act('hope.add', { text })} /></Card>}
    {trip.proposals.length > 0 && <Fold title="大家的提議" icon="chat"><Proposals trip={trip} edit={false} /></Fold>}
  </>
}
