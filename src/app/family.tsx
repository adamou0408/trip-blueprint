import { useState } from 'preact/hooks'
import { DUTY, type Mine } from '../core/duty'
import { addDays, type Now } from '../core/road'
import { artFor } from '../core/glance'
import type { hopeList } from '../core/hopes'
import { moodOf } from '../core/mood'
import { placeOf, type Place } from '../core/places'
import type { Day, Duty, Member, Trip } from '../core/types'
import { Icon, Scene } from './art'
import { Drive, Road } from './road'
import { Discuss } from './discuss'
import { SpotArt } from './spot'
import { act, clock, inviteLink, isLinked, lookOf, myId, query, setAs, toast } from './store'
import { AddLine, Card, Fold, guess, mapsLink } from './ui'

const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
function stateOf(t: Trip, m: Member): [string, string] {
  const r = t.replies[m.id]
  if (r) return r.stale ? ['改過，要再看', 'mid'] : r.ok ? ['可以', 'ok'] : ['想調整', 'bad']
  return t.invited[m.id] ? ['等回覆', 'mid'] : m.age === 'kid' ? ['跟著大人', ''] : ['還沒邀請', '']
}
/** 選分工：只影響先看到什麼。 */
function Duties({ m }: { m: Member }) {
  const on = m.duties ?? []
  return <div class="duties" role="group" aria-label={`${m.name}的分工`}>{(Object.keys(DUTY) as Duty[]).filter((d) => d !== 'drive' || m.age !== 'kid').map((d) => <button key={d} aria-pressed={on.includes(d)} onClick={() => act('member.duty', { member: m.id, duties: on.includes(d) ? on.filter((x) => x !== d) : [...on, d] })}><Icon n={DUTY[d].icon} size={22} />{DUTY[d].name}</button>)}</div>
}
/** 定案：大家看過、沒意見了，開團的人按下去；想再改就打開。 */
function Settle({ trip, boss }: { trip: Trip; boss: boolean }) {
  // 小孩不用回覆
  const asks = trip.members.slice(1).filter((m) => m.age !== 'kid' || trip.invited[m.id]), ok = asks.filter((m) => trip.replies[m.id]?.ok && !trip.replies[m.id]!.stale).length, n = asks.length
  if (trip.settled) return <Card cls="settled"><p class="finished"><Icon n="check" size={28} />定案了</p><p class="hint">{boss ? '大家還能討論，只有你能直接改。' : '想改就提議，開團的人會看到。'}</p>{boss && <button class="wide" onClick={() => act('trip.settle', { done: false })}>再打開，讓大家改</button>}</Card>
  if (!trip.plan.length || trip.members.length < 2) return null
  return <Card title="定案" icon="check"><div class="agree" role="img" aria-label={`${n} 人裡 ${ok} 人說可以`}>{asks.map((m) => { const r = trip.replies[m.id]; return <span key={m.id} class={r?.ok && !r.stale ? 'on' : ''}><Icon n={m.age} size={26} /></span> })}<b>{ok === n ? '大家都說可以' : `${ok} 人說可以，還差 ${n - ok} 人`}</b></div>
    {boss ? <button class={`wide ${ok === n ? 'primary big' : ''}`} onClick={() => act('trip.settle', { done: true })}><Icon n="check" />就這樣定案</button> : <p class="hint">現在大家都能改。定案由開團的人按。</p>}</Card>
}
/** 一起去的人：誰回覆了、在談什麼、能不能定案。 */
export function People({ trip, boss }: { trip: Trip; boss: boolean }) {
  const me = myId(trip), rest = trip.members.slice(1)
  const first = rest.find((m) => !trip.invited[m.id] && m.age !== 'kid')
  const real = isLinked(trip), asked = !boss || !!trip.settled || rest.some((m) => trip.invited[m.id] || trip.replies[m.id])
  return <>
    {asked && <><Settle trip={trip} boss={boss} /><Card title="大家在談" icon="chat"><Discuss trip={trip} all /></Card></>}
    <Card title={rest.length ? '一起去的人' : '只有你一個人'} icon="needs">
      {rest.map((m) => { const [word, tone] = stateOf(trip, m), mine = m.id === me; return <div class="person" key={m.id}><span class="face"><Icon n={m.age} size={30} /></span><b>{m.name}{mine && '（你）'}</b><em class={tone}>{word}</em>{(boss || mine) && <Duties m={m} />}
        {!boss || (m.age === 'kid' && !trip.invited[m.id]) ? null : real ? trip.invited[m.id] ? <div class="pair"><button onClick={() => void inviteLink(trip, m.id)}><Icon n="link" />再傳一次</button><button onClick={() => { if (act('member.uninvite', { member: m.id })) toast(`${m.name}的連結打不開了`) }}>收回</button></div>
          : <button class={m === first ? 'primary' : ''} onClick={() => void inviteLink(trip, m.id)}><Icon n="link" />邀請一起編</button>
        : trip.invited[m.id] ? <button onClick={() => setAs(m.id)}><Icon n="phone" />用他的手機看</button> : <button class={m === first ? 'primary' : ''} onClick={() => { if (act('member.invite', { member: m.id })) toast(`邀請${m.name}（模擬，沒有真的傳出去）`) }}><Icon n="trip" />邀請一起編</button>}</div> })}
      {!rest.length && <p class="hint">在「去哪裡」加上一起去的人。</p>}
      {boss && rest.length > 0 && <p class="fine">{real ? '拿到連結的人就能看、能改、能討論，只傳給本人。' : '這趟只存在這支手機，先切換身分試試。存到雲端的旅行才有真的連結。'}</p>}
    </Card>
    {!asked && <><Card title="大家在談" icon="chat"><Discuss trip={trip} all /></Card><Settle trip={trip} boss={boss} /></>}
  </>
}
/** 一天一格，點了看那天做什麼。分享頁也用同一個。 */
export function DayTiles({ plan, start = '', place }: { place: Place['scene']; plan: { kind: string; title: string; items: { time: string; title: string }[] }[]; start?: string }) {
  const [at, setAt] = useState<number | null>(null)
  const d = at === null ? null : plan[at]
  return <>
    <div class="daytiles">{plan.map((x, n) => <button key={n} class={`art ${x.kind}`} aria-pressed={at === n} onClick={() => setAt(at === n ? null : n)}><SpotArt art={artFor(x.title, x.kind as Day['kind'])} place={place} /><i>{n + 1}</i><b>{x.title}</b>{start && <small>{md(addDays(start, n))}</small>}</button>)}</div>
    {d && <ol class="brief card">{d.items.map((i, n) => <li key={n}><time>{i.time}</time><Icon n={guess(i.title)} size={20} /><span>{i.title}</span></li>)}</ol>}
  </>
}
/** 家人打開連結看到的：一眼看懂，只要回答一件事。 */
export function Family({ trip, me, join }: { trip: Trip; me: Member; join: () => void }) {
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
    <header class="hero tall"><Scene kind={moodOf(trip).kind} seed={`f${trip.id}`} look={lookOf(trip)} /><div><h1>{trip.name}</h1><p>{trip.start ? `${md(trip.start)} 到 ${md(addDays(trip.start, trip.days - 1))}，` : ''}{trip.days} 天，{trip.members.length} 人</p></div></header>
    {voting ? <Card title="想去哪一個？" icon="vote"><div class="three pics">{trip.shortlist.map((id) => <button key={id} aria-pressed={trip.votes[me.id] === id} onClick={() => act('place.vote', { member: me.id, place: id })}><Scene kind={placeOf(id).scene} seed={`v${id}`} /><span>{placeOf(id).name}</span></button>)}</div></Card>
      : trip.plan.length ? <>
        <DayTiles place={moodOf(trip).kind} plan={trip.plan} start={trip.start} />
        {r && !r.stale ? <p class="finished"><Icon n={r.ok ? 'check' : 'chat'} size={28} />{r.ok ? '你說可以' : '說了想調整'}</p>
          : <div class="answer">{r?.stale && <p class="hint">行程改過，請再看一次</p>}<button class="primary wide big" onClick={() => act('trip.reply', { ok: true })}><Icon n="check" size={28} />可以，就這樣</button><button class="wide" onClick={() => setTalk(true)}><Icon n="chat" />想調整</button></div>}
        {trip.settled && <p class="hint center">已經定案，想改就提議</p>}
      </> : <Card icon="clock" title="還在規劃"><p class="hint">先說想做什麼，或直接進去一起排。</p></Card>}
    {talk && mine.simple ? <Card title="哪一個比較像？" icon="chat"><div class="two"><button onClick={() => say('走慢一點')}><Icon n="easy" size={30} />走慢一點</button><button onClick={() => say('少去幾個地方')}><Icon n="rest" size={30} />少去幾個</button></div></Card> : talk && <Card title="想怎麼調整？" icon="chat"><AddLine label="提議" placeholder="走慢一點、想多住一晚" onAdd={say} /></Card>}
    <button class={`wide ${!trip.plan.length && !voting && !mine.simple ? 'primary big' : ''}`} onClick={join}><Icon n="log" />{trip.settled ? '打開整趟看' : '一起編這趟'}</button>
    {mine.goal && <Fold title={`出發先開到：${mine.goal.title}`} icon={DUTY.drive.icon}><Drive goal={mine.goal} /></Fold>}
    {scout}
    {!mine.simple && <Card title="想做什麼？" icon="heart">{wishes.length > 0 && <div class="chips">{wishes.map((h) => <span class="tag" key={h.id}>{h.text}{h.state === 'placed' && <Icon n="check" size={16} />}</span>)}</div>}<AddLine label="許願" placeholder="想吃冰" onAdd={(text) => act('hope.add', { text })} /></Card>}
    {trip.proposals.length > 0 && <Fold title={`大家在談（${trip.proposals.length}）`} icon="chat"><Discuss trip={trip} all /></Fold>}
  </>
}
