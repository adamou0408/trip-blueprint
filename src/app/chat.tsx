import { useEffect, useRef, useState } from 'preact/hooks'
import { simulated, talk, type Turn } from '../core/chat'
import { askNext, saidPeople } from '../core/fill'
import type { Trip } from '../core/types'
import { Icon } from './art'
import { useDraft } from './draft'
import { aiCtx, clock, confirmAi, toast } from './store'
import { Mic } from './voice'

interface Line extends Turn { me: boolean; state?: 'done' | 'no' }
/** 對話只放在記憶體，關掉就沒了；決定要寫進行程才算數。 */
const talks = new Map<string, Line[]>()

export function Chat({ trip }: { trip: Trip }) {
  const [lines, setLines] = useState<Line[]>(talks.get(trip.id) ?? [])
  const [v, set] = useDraft(`${trip.id}/ai`)
  const [busy, setBusy] = useState(false)
  const [skip, setSkip] = useState<string[]>([])
  const end = useRef<HTMLDivElement>(null)
  const put = (next: Line[]) => { const cut = next.slice(-30); talks.set(trip.id, cut); setLines(cut) }
  useEffect(() => { if (lines.length) end.current?.scrollIntoView({ block: 'nearest' }) }, [lines.length])
  const send = async (text: string) => {
    if (!text.trim() || busy) return
    const asked = [...lines, { me: true, text: text.trim() }]
    put(asked); set(''); setBusy(true)
    try { put([...asked, { me: false, ...(await talk(trip, text, simulated, aiCtx(), clock(trip).at)) }]) } catch { put(asked); set(text); toast('沒有回答出來，再試一次') }
    setBusy(false)
  }
  const mark = (i: number, state: Line['state']) => put(lines.map((l, n) => (n === i ? { ...l, state } : l)))
  const wait = lines.at(-1)?.preview && !lines.at(-1)?.state, ask = lines.length && !wait && !busy ? askNext(trip, lines.some((l) => l.me && saidPeople(l.text, trip, clock(trip).at)) ? [...skip, 'people'] : skip) : null
  return <section class="card chat" aria-label="AI 助手">
    {lines.length > 0 && <div class="talk" aria-live="polite">{lines.map((l, i) => <div key={i} class={l.me ? 'me' : 'ai'}><p>{l.text}</p>
      {l.preview && <div class="ask-ok"><ul>{l.preview.summaries.map((s) => <li key={s}><Icon n="check" size={18} />{s}</li>)}</ul>
        {l.state === 'done' ? <p class="hint">已放進行程</p> : l.state === 'no' ? <p class="hint">沒有改</p> : <div class="row"><button class="primary" onClick={() => { if (confirmAi(l.preview!)) mark(i, 'done') }}><Icon n="check" />對，放進去</button><button onClick={() => mark(i, 'no')}>不要</button></div>}</div>}
    </div>)}
      {ask && <div class="ai askone"><p>{ask.text}</p><div class="chips">{ask.hints.map((h) => <button key={h} onClick={() => void send(h)}>{h}</button>)}<button class="text" onClick={() => setSkip([...skip, ask.id])}>先跳過</button></div>{ask.id === 'when' && <input type="date" aria-label="回答出發日" onChange={(e) => e.currentTarget.value && void send(`${e.currentTarget.value} 出發`)} />}</div>}<div ref={end} /></div>}
    <form class="add" onSubmit={(e) => { e.preventDefault(); void send(v) }}><input aria-label="跟 AI 說" maxLength={2000} value={v} placeholder="四月去東京五天，兩大一小，預算十萬" onInput={(e) => set(e.currentTarget.value)} /><Mic label="用說的問 AI" onText={(x) => set((v + x).slice(0, 2000))} /><button aria-label="送出" disabled={busy}><Icon n="trip" /></button></form>
    <p class="fine">模擬的 AI，只認得幾種說法</p>
  </section>
}
