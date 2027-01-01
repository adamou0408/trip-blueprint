import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { blockers, lastUndoable } from '../core/actions'
import { EXAMPLES } from '../core/examples'
import { placeOf } from '../core/places'
import type { statusOf } from '../core/status'
import { OPEN_STATIONS, templateOf } from '../core/template'
import type { StationId, Trip } from '../core/types'
import { Icon, Scene } from './art'
import { Hopes } from './hopes'
import { Book, Daily, Gate, Money, Needs, Pick, Ready, Route, Sights } from './stations'
import { Chat } from './chat'
import { code, setCode } from './cloud'
import { act, deleteTrip, exportTrip, newTrip, openExample, openTrip, query, setRole, useStore } from './store'
import { AddLine, Card } from './ui'
import './style.css'

type Status = ReturnType<typeof statusOf>
const VIEWS = { pick: Pick, needs: Needs, route: Route, book: Book, sights: Sights, daily: Daily, ready: Ready }
const sceneOf = (t: Trip) => placeOf(t.stops[0]?.place ?? 'taiwan').scene

function Ring({ done, total }: { done: number; total: number }) {
  const c = 2 * Math.PI * 30
  return <svg class="ring" viewBox="0 0 72 72" role="img" aria-label={`${total} 站完成 ${done} 站`}><circle cx="36" cy="36" r="30" /><circle class="v" cx="36" cy="36" r="30" stroke-dasharray={`${(c * done) / total} ${c}`} transform="rotate(-90 36 36)" /><text x="36" y="42" text-anchor="middle">{done}/{total}</text></svg>
}
/** 九站彎曲路線：顏色看狀態，點下去就進站。 */
const SPOTS = [[46, 44], [160, 44], [274, 44], [274, 136], [160, 136], [46, 136], [46, 228], [160, 228], [274, 228]] as const
function RouteMap({ trip, next, go }: { trip: Trip; next?: StationId; go: (s: StationId) => void }) {
  return (
    <div class="map">
      <svg viewBox="0 0 320 272" aria-hidden="true"><path d="M46 44H274Q312 44 312 90T274 136H46Q8 136 8 182T46 228H274" /></svg>
      {templateOf(trip.template).stations.map((s, i) => {
        const open = OPEN_STATIONS.includes(s.id)
        const st = trip.steps[s.id].status
        return <button key={s.id} disabled={!open} class={`${st} ${next === s.id ? 'next' : ''}`} style={{ left: `${(SPOTS[i]![0] / 320) * 100}%`, top: `${(SPOTS[i]![1] / 272) * 100}%` }} onClick={() => go(s.id)}>
          <span><Icon n={st === 'done' ? 'check' : st === 'recheck' ? 'alert' : s.id} size={24} /></span><b>{s.name}</b><small class="sr">{!open ? '之後開放' : { todo: '還沒確認', done: '已確認', skipped: '先略過', recheck: '要重新確認' }[st]}</small></button>
      })}
    </div>
  )
}
/** 不用 AI 也能問：直接查資料回答，和對話用同一組查詢。 */
function Ask({ trip, go }: { trip: Trip; go: (s: StationId) => void }) {
  const [q, setQ] = useState('')
  const s = query<Status>(trip, 'trip.status')
  const open = q === 'open' ? query<{ station: StationId; checks: { id: string; text: string }[] }[]>(trip, 'trip.open') : []
  const QS = [['status', '現在狀況？'], ['open', '還缺什麼？'], ['money', '花多少？']] as const
  return <>
    <div class="ask">{QS.map(([k, t]) => <button key={k} aria-pressed={q === k} onClick={() => setQ(q === k ? '' : k)}>{t}</button>)}</div>
    <div aria-live="polite">
      {q === 'status' && <Card icon="chat" title={s.ready ? '都確認好了，可以出門' : `下一步：${s.next?.name}`}><ul class="tally"><li class="ok"><b>{s.done}</b>站完成</li><li class={s.recheck.length ? 'bad' : ''}><b>{s.recheck.length}</b>站要再看</li><li class={s.open ? 'mid' : ''}><b>{s.open}</b>項沒勾</li></ul>{s.deadline && <p class="hint"><Icon n="bell" size={18} /> {s.deadline.date}，{s.deadline.title}</p>}</Card>}
      {q === 'open' && <Card icon="chat" title={`還有 ${s.open} 項`}>{open.map((o) => <button key={o.station} class="jump" onClick={() => go(o.station)}><Icon n={o.station} /><span>{templateOf(trip.template).stations.find((x) => x.id === o.station)!.name}</span><b>{o.checks.length}</b><Icon n="next" size={18} /></button>)}</Card>}
      {q === 'money' && <Money trip={trip} />}
    </div>
  </>
}
function TripHome({ trip, go, edit }: { trip: Trip; go: (s: StationId) => void; edit: boolean }) {
  const s = query<Status>(trip, 'trip.status')
  const [del, setDel] = useState(false)
  return <>
    <header class="hero"><Scene kind={sceneOf(trip)} seed={trip.stops[0]?.place ?? ''} /><Ring done={s.done} total={s.total} />
      <div><input class="title" aria-label="旅行名稱" disabled={!edit} maxLength={60} value={trip.name} onChange={(e) => act('trip.rename', { name: e.currentTarget.value.trim() || trip.name })} /><p>{trip.stops[0] ? trip.stops.map((x) => x.name).join(' → ') : '還沒選地方'}，{trip.days} 天，{trip.members.length} 人{trip.example && '（虛構範例）'}</p></div></header>
    {s.next ? <button class="primary wide big" onClick={() => go(s.next!.id)}><Icon n={s.next.id} size={28} />{s.next.status === 'recheck' ? '重新確認' : ''}{s.next.name}<Icon n="next" /></button> : <p class="finished"><Icon n="check" size={28} />可以出門了</p>}
    <Chat trip={trip} />
    <Ask trip={trip} go={go} />
    <Hopes trip={trip} edit={edit} />
    <RouteMap trip={trip} next={s.next?.id} go={go} />
    <Card title="大家的提議" icon="chat">
      {trip.proposals.map((p) => <div class="due" key={p.id}><span>{p.text}<small>{p.by}{p.status === 'accepted' ? '，已採用' : p.status === 'declined' ? '，不採用' : ''}</small></span>{edit && p.status === 'open' && <><button aria-label="採用" onClick={() => act('proposal.answer', { id: p.id, accept: true })}><Icon n="check" /></button><button aria-label="不採用" onClick={() => act('proposal.answer', { id: p.id, accept: false })}><Icon n="close" /></button></>}</div>)}
      <AddLine label="提議" placeholder="想說什麼" onAdd={(text) => act('proposal.add', { text })} />
    </Card>
    {edit && <div class="tools foot"><button onClick={() => exportTrip(trip)}><Icon n="down" />匯出</button>{del ? <><button class="danger" onClick={() => void deleteTrip(trip.id)}>真的刪除</button><button onClick={() => setDel(false)}>留著</button></> : <button onClick={() => setDel(true)}><Icon n="trash" />刪除</button>}</div>}
  </>
}
function StationView({ trip, id, edit, go }: { trip: Trip; id: StationId; edit: boolean; go: (s: StationId | null) => void }) {
  const V = VIEWS[id as keyof typeof VIEWS]
  const why = blockers(trip, id)
  const st = trip.steps[id].status
  const i = OPEN_STATIONS.indexOf(id)
  const after = OPEN_STATIONS[i + 1] ?? null
  const ds = trip.decisions.filter((d) => d.station === id)
  return <>
    <nav class="rail" aria-label="各站">{OPEN_STATIONS.map((s) => <button key={s} class={trip.steps[s].status} aria-current={s === id ? 'step' : undefined} aria-label={templateOf(trip.template).stations.find((x) => x.id === s)!.name} onClick={() => go(s)}><Icon n={s} size={20} /></button>)}</nav>
    <h1 tabIndex={-1}>{templateOf(trip.template).stations[i]!.name}</h1>
    <V trip={trip} edit={edit} />
    {(id === 'sights' || (id === 'daily' && query<Status>(trip, 'trip.status').mustLeft > 0)) && <Hopes trip={trip} edit={edit} />}
    <Gate trip={trip} station={id} />
    {(ds.length > 0 || edit) && <Card title="為什麼這樣決定" icon="log">{ds.map((d) => <div class="why" key={d.id}><b>{d.choice}</b>{d.reason && <span>{d.reason}</span>}{d.rejected && <small>沒選：{d.rejected}</small>}</div>)}{edit && <AddLine label="記一個決定" placeholder="記一個決定" onAdd={(choice) => act('decision.add', { station: id, choice })} />}</Card>}
    <div class="bottom">
      {st === 'done' ? <button class="primary" onClick={() => go(after)}><Icon n="check" />已確認，{after ? '下一站' : '回首頁'}</button>
        : <button class="primary" disabled={why.length > 0} onClick={() => { if (act('station.confirm', { station: id })) go(after) }}>{why[0] ?? '確認這一站'}</button>}
      {edit && st !== 'done' && id !== 'ready' && trip.stops.length > 0 && <button onClick={() => { if (act('station.skip', { station: id })) go(after) }}>先略過</button>}
    </div>
  </>
}
function History({ trip, close, edit }: { trip: Trip; close: () => void; edit: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const undone = new Set(trip.log.map((l) => l.undoes))
  return <dialog ref={ref} onClose={close}><header><h2><Icon n="log" />改過什麼</h2><button aria-label="關閉" onClick={() => ref.current?.close()}><Icon n="close" /></button></header>
    {edit && <button class="wide" disabled={!lastUndoable(trip)} onClick={() => act('trip.undo')}><Icon n="undo" />復原上一步</button>}
    <ol>{trip.log.slice(-80).reverse().map((l) => <li key={l.id} class={undone.has(l.id) ? 'undone' : ''}><Icon n={l.undoes ? 'undo' : l.action.startsWith('check') ? 'check' : 'log'} size={18} /><span>{l.summary}<small>{l.by}，{new Date(l.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></span></li>)}</ol></dialog>
}
function Home({ trips, cloud }: { trips: Trip[]; cloud: boolean }) {
  const [pass, setPass] = useState(code())
  return <>
    <header class="welcome"><Scene kind="sea" seed="home" /><h1>旅行藍圖</h1><p>第一次去，也能放心出門</p></header>
    <button class="primary wide big" onClick={() => void newTrip()}><Icon n="plus" size={28} />開始一趟旅行</button>
    {cloud && <label class="field pass"><Icon n="cloud" /><input type="password" autocomplete="off" aria-label="測試通行碼" placeholder="測試通行碼，存到雲端用" value={pass} onInput={(e) => { setPass(e.currentTarget.value); setCode(e.currentTarget.value.trim()) }} /></label>}
    {trips.length > 0 && <><h2>我的旅行</h2><div class="tiles">{trips.map((t) => <button key={t.id} onClick={() => openTrip(t.id)}><Scene kind={sceneOf(t)} seed={t.stops[0]?.place ?? ''} /><b>{t.name}</b><small>{t.days} 天，{t.members.length} 人</small></button>)}</div></>}
    <h2>看範例</h2><div class="tiles">{EXAMPLES.map((e) => <button key={e.id} onClick={() => openExample(e.id)}><Scene kind={placeOf(e.stops[Math.floor((e.stops.length - 1) / 2)]![0]).scene} seed={e.id} /><b>{e.name}</b><small>{e.party.reduce((a, b) => a + b, 0)} 人，虛構</small></button>)}</div>
  </>
}
function App() {
  const s = useStore()
  const trip = s.trips.find((t) => t.id === s.current)
  const [at, setAt] = useState<StationId | null>(null)
  const [log, setLog] = useState(false)
  const edit = s.role === 'planner'
  useEffect(() => { setAt(null) }, [s.current])
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } scrollTo(0, 0); document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true }) }, [at, s.current])
  return <>
    {trip && <div class="top"><button aria-label="返回" onClick={() => (at ? setAt(null) : openTrip(null))}><Icon n="back" /></button>
      <div class="seg role" role="group" aria-label="用誰的身分看"><button aria-pressed={edit} onClick={() => setRole('planner')}>規劃者</button><button aria-pressed={!edit} onClick={() => setRole('companion')}>家人</button></div>
      <button aria-label="改過什麼" onClick={() => setLog(true)}><Icon n="log" /></button></div>}
    {s.waiting > 0 && <p class="warn" role="status"><Icon n="cloud" />{s.waiting} 個修改還沒傳上去，連上網會自動傳</p>}
    {s.unsaved && <p class="warn" role="alert"><Icon n="alert" />手機空間不足，剛才的修改沒有存到。先匯出行程。</p>}
    <main>{!trip ? <Home trips={s.trips} cloud={s.cloud} /> : at ? <StationView key={at} trip={trip} id={at} edit={edit} go={setAt} /> : <TripHome key={trip.id} trip={trip} go={setAt} edit={edit} />}</main>
    {log && trip && <History trip={trip} edit={edit} close={() => setLog(false)} />}
    <p class={`toast ${s.toast ? 'show' : ''}`} role="status">{s.toast}</p>
  </>
}
render(<App />, document.getElementById('app')!)
