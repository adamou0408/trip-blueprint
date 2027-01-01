import { useState } from 'preact/hooks'
import { topicOf } from '../core/actions'
import type { Trip } from '../core/types'
import { Icon } from './art'
import { act, myId, useStore } from './store'
import { AddLine } from './ui'

/** 討論：提議、贊成反對、接著說、採用。針對某一天或某個地方的，用 on 篩選。 */
export function Discuss({ trip, on, all = false }: { trip: Trip; on?: string; all?: boolean }) {
  const { role } = useStore(), me = myId(trip)
  const [open, setOpen] = useState('')
  const can = role === 'planner' || !trip.settled
  const list = trip.proposals.filter((p) => all || p.on === on).sort((a, b) => +(a.status !== 'open') - +(b.status !== 'open'))
  return <div class="discuss">
    {list.map((p) => {
      const v = Object.values(p.votes ?? {}), mine = p.votes?.[me], topic = all && p.on && topicOf(trip, p.on)
      const vote = (ok: boolean) => act('proposal.vote', { id: p.id, ok: mine === ok ? null : ok })
      return <article key={p.id} class={p.status}>
        <p><b>{p.by}</b>{topic && <small class="topic">{topic}</small>}</p><p>{p.text}</p>
        {p.says?.map((s, i) => <p key={i} class="say"><b>{s.by}</b>{s.text}</p>)}
        {p.status === 'open' ? <div class="tools"><button aria-pressed={mine === true} aria-label={`贊成：${p.text}`} onClick={() => vote(true)}><Icon n="vote" size={18} />{v.filter(Boolean).length || ''}</button><button class="down" aria-pressed={mine === false} aria-label={`反對：${p.text}`} onClick={() => vote(false)}><Icon n="vote" size={18} />{v.filter((x) => !x).length || ''}</button>
          <button aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? '' : p.id)}><Icon n="chat" size={18} />回</button>
          {can && <><button aria-label="採用" onClick={() => act('proposal.answer', { id: p.id, accept: true })}><Icon n="check" size={18} />採用</button><button aria-label="不採用" onClick={() => act('proposal.answer', { id: p.id, accept: false })}><Icon n="close" size={18} /></button></>}</div>
          : <small>{p.status === 'accepted' ? '採用了，記得改進行程' : '不採用'}</small>}
        {open === p.id && <AddLine label="接著說" placeholder="我覺得…" draft={`say${p.id}`} onAdd={(text) => act('proposal.say', { id: p.id, text })} />}
      </article>
    })}
    <AddLine label={on ? '提議' : '提議一件事'} draft={`talk${on ?? ''}`} placeholder="這裡改成…好不好" onAdd={(text) => act('proposal.add', { text, ...(on ? { on } : {}) })} />
  </div>
}
export const openTalks = (t: Trip, on?: string) => t.proposals.filter((p) => p.status === 'open' && (!on || p.on === on)).length
