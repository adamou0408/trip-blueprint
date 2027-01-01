import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { blockers, lastUndoable } from '../core/actions'
import { EXAMPLES } from '../core/examples'
import { festivalCard, festivalOf, FESTIVALS } from '../core/festivals'
import { placeOf } from '../core/places'
import type { statusOf } from '../core/status'
import { OPEN_STATIONS, templateOf } from '../core/template'
import type { StationId, Trip } from '../core/types'
import { SIMULATED } from '../core/words'
import { Icon, Scene } from './art'
import { Family, People } from './family'
import { Guide } from './guide'
import { Hopes } from './hopes'
import { Road } from './road'
import { FestivalPage, Habits, SendLink, Share, SharedPage, TripCard, Where } from './share'
import { Book, Daily, Gate, Needs, Pick, Ready, Route, Sights } from './stations'
import { Chat } from './chat'
import { code, setCode, who } from './cloud'
import { act, deleteTrip, exportTrip, lookOf, newTrip, openExample, openFestival, openTrip, query, setAs, useStore } from './store'
import { AddLine, Fold } from './ui'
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
        const st = trip.steps[s.id].status
        return <button key={s.id} class={`${st} ${next === s.id ? 'next' : ''}`} style={{ left: `${(SPOTS[i]![0] / 320) * 100}%`, top: `${(SPOTS[i]![1] / 272) * 100}%` }} onClick={() => go(s.id)}>
          <span><Icon n={st === 'done' ? 'check' : st === 'recheck' ? 'alert' : s.id} size={24} /></span><b>{s.name}</b><small class="sr">{{ todo: '還沒確認', done: '已確認', skipped: '先略過', recheck: '要重新確認' }[st]}</small></button>
      })}
    </div>
  )
}
const TABS = [['plan', 'route', '規劃'], ['road', 'trip', '旅途'], ['people', 'needs', '家人'], ['share', 'review', '分享']] as const
type Tab = (typeof TABS)[number][0]
/** 每個分頁只有一件主要的事，其他收起來。 */
function TripHome({ trip, go, edit, tab, setTab, log }: { log: () => void; trip: Trip; go: (s: StationId) => void; edit: boolean; tab: Tab; setTab: (t: Tab) => void }) {
  const s = query<Status>(trip, 'trip.status')
  const [del, setDel] = useState(false)
  const jump = (id: StationId) => (id === 'trip' ? setTab('road') : id === 'review' ? setTab('share') : go(id))
  const fest = festivalOf(trip)
  return <>
    {tab === 'plan' && <>
      <header class="hero"><Scene kind={sceneOf(trip)} seed={trip.stops[0]?.place ?? ''} look={lookOf(trip)} /><Ring done={s.done} total={s.total} />
        <div><input class="title" aria-label="旅行名稱" disabled={!edit} maxLength={60} value={trip.name} onChange={(e) => act('trip.rename', { name: e.currentTarget.value.trim() || trip.name })} /><p>{trip.stops[0] ? trip.stops.map((x) => x.name).join(' → ') : '還沒選地方'}，{trip.days} 天，{trip.members.length} 人{trip.example && '（虛構範例）'}</p></div></header>
      {s.next ? <button class="primary wide big" onClick={() => go(s.next!.id)}><Icon n={s.next.id} size={28} />{s.next.status === 'recheck' ? '重新確認' : ''}{s.next.name}<Icon n="next" /></button> : <button class="primary wide big" onClick={() => setTab('road')}><Icon n="check" size={28} />可以出門了<Icon n="next" /></button>}
      {fest && <p class="tip"><Icon n="coin" size={20} />{fest.name}想省錢：{fest.cheap}{!fest.fixed && '。日期是估計'}</p>}
      {trip.from?.length ? <p class="tip"><Icon n="heart" size={20} />參考「{trip.from.at(-1)!.name}」</p> : null}
      <Guide trip={trip} go={jump} people={() => setTab('people')} log={log} map={<RouteMap trip={trip} next={s.next?.id} go={jump} />} />
      <Chat trip={trip} />
      <Hopes trip={trip} edit={edit} />
      {edit && <Fold title="更多" icon="other"><div class="tools foot"><button onClick={() => exportTrip(trip)}><Icon n="down" />匯出</button>{del ? <><button class="danger" onClick={() => void deleteTrip(trip.id)}>真的刪除</button><button onClick={() => setDel(false)}>留著</button></> : <button onClick={() => setDel(true)}><Icon n="trash" />刪除</button>}</div></Fold>}
    </>}
    {tab === 'road' && <Road trip={trip} edit={edit} share={() => setTab('share')} />}
    {tab === 'people' && <People trip={trip} edit={edit} />}
    {tab === 'share' && <Share trip={trip} />}
    <nav class="tabs" aria-label="分頁">{TABS.map(([k, i, t]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); scrollTo(0, 0) }}><Icon n={i} size={24} />{t}{k === 'people' && s.proposals > 0 && <i>{s.proposals}</i>}</button>)}</nav>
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
    {(id === 'sights' || (id === 'daily' && query<Status>(trip, 'trip.status').mustLeft > 0)) && <Hopes trip={trip} edit={edit} open />}
    <Gate trip={trip} station={id} />
    {(ds.length > 0 || edit) && <Fold title={`為什麼這樣決定${ds.length ? `（${ds.length}）` : ''}`} icon="log">{ds.map((d) => <div class="why" key={d.id}><b>{d.choice}</b>{d.reason && <span>{d.reason}</span>}{d.rejected && <small>沒選：{d.rejected}</small>}</div>)}{edit && <AddLine label="記一個決定" placeholder="記一個決定" onAdd={(choice) => act('decision.add', { station: id, choice })} />}</Fold>}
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
  const [tidy, setTidy] = useState(false)
  const [sure, setSure] = useState('')
  const fakes = SIMULATED.filter((x) => !(x.local && cloud && pass))
  return <>
    <header class="welcome"><Scene kind="sea" seed="home" /><h1>旅行藍圖</h1><p>第一次去，也能放心出門</p></header>
    <button class="primary wide big" onClick={() => void newTrip()}><Icon n="plus" size={28} />開始一趟旅行</button>
    {cloud && <label class="field pass"><Icon n="cloud" /><input type="password" autocomplete="off" aria-label="測試通行碼" placeholder="測試通行碼，存到雲端用" value={pass} onInput={(e) => { setPass(e.currentTarget.value); setCode(e.currentTarget.value.trim()) }} /></label>}
    {trips.length > 0 && <><h2 class="row">我的旅行<button class="text" aria-pressed={tidy} onClick={() => setTidy(!tidy)}>{tidy ? '好了' : '整理'}</button></h2><div class="tiles">{trips.map((t) => <div key={t.id} class="tile"><button onClick={() => openTrip(t.id)}><Scene kind={sceneOf(t)} seed={t.id} look={lookOf(t)} /><b>{t.name}</b><small>{t.days} 天，{t.members.length} 人{t.example && '，範例'}</small></button>
      {tidy && (sure === t.id ? <button class="danger" onClick={() => void deleteTrip(t.id)}>真的拿掉</button> : <button aria-label={`拿掉${t.name}`} onClick={() => setSure(t.id)}><Icon n="trash" />拿掉</button>)}</div>)}</div></>}
    <h2>跟著節慶去</h2><div class="fest">{FESTIVALS.map((f) => { const c = festivalCard(f); return <button key={f.id} onClick={() => openFestival(f)}><Scene kind={placeOf(f.place).scene} seed={f.id} look={f.look} /><Where abroad={c.abroad} where={c.where} /><b>{f.name}</b><small>{c.month}，{f.days} 天</small></button> })}</div>
    <h2>看別人怎麼玩</h2><div class="refs">{EXAMPLES.map((e) => <TripCard key={e.id} example x={{ id: e.id, name: e.name, groups: e.groups, party: { adult: e.party[0]!, elder: e.party[1]!, kid: e.party[2]! }, stops: e.stops.map(([place, name, nights]) => ({ place, name, nights })), plan: e.days, spots: e.spots.map((s) => ({ ...s, type: 'sight' as const, note: '' })) }} onClick={() => openExample(e.id)} />)}</div>
    <Habits />
    <Fold title={`還在模擬的 ${fakes.length} 樣`} icon="hint"><ul class="fakes">{fakes.map((x) => <li key={x.what}><b>{x.what}</b><span>{x.now}</span><small>之後：{x.real}</small></li>)}</ul></Fold>
  </>
}
function App() {
  const s = useStore()
  const trip = s.trips.find((t) => t.id === s.current)
  const [at, setAt] = useState<StationId | null>(null)
  const [log, setLog] = useState(false)
  const [tab, setTab] = useState<Tab>('plan')
  const me = trip?.members.find((m) => m.id === s.as)
  const edit = !me
  /** 真的用家人的連結打開，不是模擬 */
  const guest = !!me && !!trip && who(trip.id) === me.id
  useEffect(() => { setAt(null); setTab('plan') }, [s.current])
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } scrollTo(0, 0); document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true }) }, [at, s.current, s.as, !s.shared, !s.festival])
  if (s.shared || (s.festival && !trip)) return <><main>{s.shared ? <SharedPage x={s.shared} /> : <FestivalPage f={s.festival!} />}</main><p class={`toast ${s.toast ? 'show' : ''}`} role="status">{s.toast}</p></>
  return <>
    {trip && <div class="top"><button aria-label="返回" onClick={() => (guest ? openTrip(null) : me ? setAs(null) : at ? setAt(null) : tab !== 'plan' ? setTab('plan') : openTrip(null))}><Icon n="back" /></button>
      {guest ? <b>{me.name}</b> : me ? <button class="whose" onClick={() => setAs(null)}><Icon n="phone" />{me.name}的手機（模擬），關掉</button> : <b>{at || tab !== 'plan' ? trip.name : ''}</b>}
      {!me && <button aria-label="改過什麼" onClick={() => setLog(true)}><Icon n="log" /></button>}</div>}
    {s.waiting > 0 && <p class="warn" role="status"><Icon n="cloud" />{s.waiting} 個修改還沒傳上去，連上網會自動傳</p>}
    {s.unsaved && <p class="warn" role="alert"><Icon n="alert" />手機空間不足，剛才的修改沒有存到。先匯出行程。</p>}
    <main>{!trip ? <Home trips={s.trips} cloud={s.cloud} /> : me ? <Family key={me.id} trip={trip} me={me} /> : at ? <StationView key={at} trip={trip} id={at} edit={edit} go={setAt} /> : <TripHome key={trip.id} trip={trip} go={setAt} edit={edit} tab={tab} setTab={setTab} log={() => setLog(true)} />}</main>
    {s.link && <SendLink {...s.link} />}
    {log && trip && <History trip={trip} edit={edit} close={() => setLog(false)} />}
    <p class={`toast ${s.toast ? 'show' : ''}`} role="status">{s.toast}</p>
  </>
}
render(<App />, document.getElementById('app')!)
