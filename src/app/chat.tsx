import { useEffect, useRef, useState } from 'preact/hooks'
import type { Turn } from '../core/chat'
import { askNext, saidPeople } from '../core/fill'
import type { StationId, Trip } from '../core/types'
import { Icon } from './art'
import { useDraft } from './draft'
import { askChat, brainOf, clock, confirmAi, toast, useStore } from './store'
import { Mic } from './voice'

interface Line extends Turn { me: boolean; state?: 'done' | 'no' }
/** 現在回答的是真的 Claude 還是模擬的，為什麼。 */
const WHO = {
  on: '真的 Claude。你說的和這趟的內容會送給它，同行的人的名字先換成代號',
  near: '真的 Claude。這個月的額度快用完了，用完會先換成模擬的',
  today: '你今天的 Claude 份量用完了，明天恢復。現在是模擬的，只認得幾種說法',
  month: '這個月的 Claude 額度用完了，下個月 1 號恢復。現在是模擬的，只認得幾種說法',
  down: '現在連不上 Claude，先用模擬的，只認得幾種說法',
  off: '模擬的 AI，只認得幾種說法',
} as const
/** 對話只放在記憶體，關掉就沒了；決定要寫進行程才算數。 */
const talks = new Map<string, Line[]>()

export function Chat({ trip, next, go }: { trip: Trip; next: { id: StationId; name: string } | null | undefined; go: (s: StationId) => void }) {
  useStore()
  const brain = brainOf(trip)
  const [lines, setLines] = useState<Line[]>(talks.get(trip.id) ?? [])
  const [v, set] = useDraft(`${trip.id}/ai`)
  const [busy, setBusy] = useState(false)
  const [skip, setSkip] = useState<string[]>([])
  const end = useRef<HTMLDivElement>(null)
  const put = (next: Line[]) => { const cut = next.slice(-30); talks.set(trip.id, cut); setLines(cut) }
  const send = async (text: string) => {
    if (!text.trim() || busy) return
    const asked = [...lines, { me: true, text: text.trim() }]
    put(asked); set(''); setBusy(true)
    try { put([...asked, { me: false, ...(await askChat(trip, text, lines)) }]) } catch { put(asked); set(text); toast('沒有回答出來，再試一次') }
    setBusy(false)
  }
  const mark = (i: number, state: Line['state']) => put(lines.map((l, n) => (n === i ? { ...l, state } : l)))
  const wait = lines.at(-1)?.preview && !lines.at(-1)?.state, ask = lines.length && !wait && !busy ? askNext(trip, lines.some((l) => l.me && saidPeople(l.text, trip, clock(trip).at)) ? [...skip, 'people'] : skip) : null
  // 放進去之後要看得到接下來做什麼：還缺的先問，都有了就帶去下一步
  const ready = !ask && !busy && lines.at(-1)?.state === 'done' && next
  useEffect(() => { if (lines.length) end.current?.scrollIntoView({ block: 'nearest' }) }, [lines.length, lines.at(-1)?.state, ask?.id])
  return <section class="card chat" aria-label="AI 助手">
    {lines.length > 0 && <div class="talk" aria-live="polite">{lines.map((l, i) => <div key={i} class={l.me ? 'me' : 'ai'}><p>{l.text}</p>
      {l.preview && <div class="ask-ok"><ul>{l.preview.summaries.map((s) => <li key={s}><Icon n="check" size={18} />{s}</li>)}</ul>
        {l.state === 'done' ? <p class="hint">已放進行程</p> : l.state === 'no' ? <p class="hint">沒有改</p> : <div class="row"><button class="primary" onClick={() => { if (confirmAi(l.preview!)) mark(i, 'done') }}><Icon n="check" />對，放進去</button><button onClick={() => mark(i, 'no')}>不要</button></div>}</div>}
    </div>)}
      {ask && <div class="ai askone"><p>{ask.text}</p><div class="chips">{ask.hints.map((h) => <button key={h} onClick={() => void send(h)}>{h}</button>)}<button class="text" onClick={() => setSkip([...skip, ask.id])}>先跳過</button></div>{ask.id === 'when' && <input type="date" aria-label="回答出發日" onChange={(e) => e.currentTarget.value && void send(`${e.currentTarget.value} 出發`)} />}</div>}
      {ready && <button class="primary wide" onClick={() => go(ready.id)}>接下來：{ready.name}<Icon n="next" /></button>}<div ref={end} class="talkend" /></div>}
    <form class="add" onSubmit={(e) => { e.preventDefault(); void send(v) }}><input aria-label="跟 AI 說" maxLength={2000} value={v} placeholder="四月去東京五天，兩大一小，預算十萬" onInput={(e) => set(e.currentTarget.value)} /><Mic label="用說的問 AI" onText={(x) => set((v + x).slice(0, 2000))} /><button aria-label="送出" disabled={busy}><Icon n="trip" /></button></form>
    <p class="fine" role="status">{busy && brain ? 'Claude 在想' : WHO[brain?.state ?? 'off']}</p>
  </section>
}
