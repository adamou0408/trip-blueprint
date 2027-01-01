import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { blockers, lastUndoable, restoreCost } from '../core/actions'
import { EXAMPLES } from '../core/examples'
import { festivalCard, festivalOf, festivalsIn } from '../core/festivals'
import { moodOf, moodOfShared } from '../core/mood'
import { placeOf } from '../core/places'
import { fieldsOf, ownScreen } from '../core/spec'
import type { statusOf } from '../core/status'
import { OPEN_STATIONS, stationName, tipOf } from '../core/template'
import type { StationId, Trip } from '../core/types'
import { SIMULATED } from '../core/words'
import { Icon, Scene } from './art'
import { Desk, useDesk } from './desk'
import { Connect, Devices } from './connect'
import { Family, People } from './family'
import { Guide } from './guide'
import { Hopes } from './hopes'
import { Road } from './road'
import { FestivalPage, Habits, SendLink, Share, SharedPage, TripCard, Where } from './share'
import { Book, Daily, Needs, Pick, Ready, Sights } from './stations'
import { Chat } from './chat'
import { code, setCode, who } from './cloud'
import { Breakdown } from './money'
import { Table } from './table'
import { act, clock, deleteTrip, exportTrip, fillStep, hideSaved, isLinked, lookOf, myId, newTrip, openExample, openFestival, openTrip, query, setAs, toast, useStore } from './store'
import { AddLine, Fold } from './ui'
import './style.css'
import './festive.css'

type Status = ReturnType<typeof statusOf>
const VIEWS = { needs: Needs, book: Book, sights: Sights, daily: Daily, ready: Ready }
const sceneOf = (t: Trip) => moodOf(t).kind

/** 要做的六步：點哪個就去哪個，隨時可以回來補。 */
function Steps({ trip, s, go }: { trip: Trip; s: Status; go: (s: StationId) => void }) {
  return <section class="card steps" aria-label="要做的六步"><h2 class="row"><span><Icon n="ready" />要做的六步</span><small>{s.done ? `完成 ${s.done} 步` : '還沒開始'}</small></h2>
    <ol>{s.stations.map((x, i) => <li key={x.id}><button class={`${x.status} ${s.next?.id === x.id ? 'next' : ''}`} onClick={() => go(x.id)}><i>{x.status === 'done' ? <Icon n="check" size={20} /> : x.status === 'recheck' ? <Icon n="alert" size={20} /> : i + 1}</i><span>{x.name}</span><small class="sr">{{ todo: '還沒做', done: '做好了', skipped: '先跳過', recheck: '要重新確認' }[x.status]}</small></button></li>)}</ol>
    <p class="hint">{s.recheck.length ? '前面改過，紅色的再看一次就好' : '隨時可以補，也可以先跳過'}</p></section>
}
const TABS = [['plan', 'route', '規劃'], ['table', 'log', '表格'], ['road', 'trip', '旅途'], ['people', 'needs', '大家'], ['share', 'review', '分享']] as const
type Tab = (typeof TABS)[number][0]
/** 每個分頁只有一件主要的事，其他收起來。 */
function TripHome({ trip, go, edit, boss, tab, setTab, log }: { log: () => void; trip: Trip; go: (s: StationId) => void; edit: boolean; boss: boolean; tab: Tab; setTab: (t: Tab) => void }) {
  const s = query<Status>(trip, 'trip.status')
  const [del, setDel] = useState(false)
  const fest = festivalOf(trip), desk = useDesk(trip, edit)
  return <>
    {tab === 'plan' && <>
      <header class="hero"><Scene kind={sceneOf(trip)} seed={trip.stops[0]?.place ?? ''} look={lookOf(trip)} />
        <div><input class="title" aria-label="旅行名稱" disabled={!edit} maxLength={60} value={trip.name} onChange={(e) => act('trip.rename', { name: e.currentTarget.value.trim() || trip.name })} /><p>{trip.stops[0] ? trip.stops.map((x) => x.name).join(' → ') : '還沒選地方'}，{trip.days} 天，{trip.members.length} 人{trip.example && '（虛構範例）'}</p></div></header>
      {desk && <Desk trip={trip} go={go} />}
      {s.next ? <button class={`${desk === 'main' ? '' : 'primary '}wide big`} onClick={() => go(s.next!.id)}><Icon n={s.next.id} size={28} />{s.next.status === 'recheck' ? '重新確認' : trip.stops.length ? '' : '先'}{s.next.name}<Icon n="next" /></button> : <button class="primary wide big" onClick={() => setTab('road')}><Icon n="check" size={28} />可以出門了<Icon n="next" /></button>}
      {trip.settled && <p class="tip"><Icon n="check" size={20} />定案了{edit ? '，只有你能直接改' : '，想改就到「大家」提議'}</p>}
      {!trip.stops.length && <Chat trip={trip} next={s.next} go={go} />}
      <Steps trip={trip} s={s} go={go} />
      {fest && <p class="tip"><Icon n="coin" size={20} />{fest.name}想省錢：{fest.cheap}{!fest.fixed && '。日期是估計'}</p>}
      {trip.from?.length ? <p class="tip"><Icon n="heart" size={20} />參考「{trip.from.at(-1)!.name}」</p> : null}
      {trip.stops.length > 0 && <Guide trip={trip} go={go} people={() => setTab('people')} log={log} cost={<Breakdown trip={trip} edit={edit} />} />}
      {trip.stops.length > 0 && <Chat trip={trip} next={s.next} go={go} />}
      <Hopes trip={trip} edit={edit} />
      {boss && isLinked(trip) && <Connect />}
      {boss && <Fold title="更多" icon="other"><div class="tools foot"><button onClick={() => exportTrip(trip)}><Icon n="down" />匯出</button>{del ? <><button class="danger" onClick={() => void deleteTrip(trip.id)}>真的刪除</button><button onClick={() => setDel(false)}>留著</button></> : <button onClick={() => setDel(true)}><Icon n="trash" />刪除</button>}</div></Fold>}
    </>}
    {tab === 'table' && <Table trip={trip} edit={edit} />}
    {tab === 'road' && <Road trip={trip} edit={edit} share={() => (boss ? setTab('share') : toast('分享由開團的人傳'))} />}
    {tab === 'people' && <People trip={trip} boss={boss} />}
    {tab === 'share' && boss && <Share trip={trip} />}
    {(trip.stops.length > 0 || trip.hopes.length > 0 || trip.shortlist.length > 0) && <nav class="tabs" aria-label="分頁">{TABS.filter(([k]) => (boss || k !== 'share') && (trip.plan.length > 0 || k === 'plan' || k === 'people')).map(([k, i, t]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); scrollTo(0, 0) }}><Icon n={i} size={24} />{t}{k === 'people' && s.proposals > 0 && <i>{s.proposals}</i>}</button>)}</nav>}
  </>
}
function StationView({ trip, id, edit, go }: { trip: Trip; id: StationId; edit: boolean; go: (s: StationId | null) => void }) {
  const V = id === 'pick' ? null : VIEWS[id as keyof typeof VIEWS]
  const why = blockers(trip, id), st = trip.steps[id].status
  const i = OPEN_STATIONS.indexOf(id), after = OPEN_STATIONS[i + 1] ?? null
  const tip = tipOf(trip, id), at = (f: string) => fieldsOf(trip).find((x) => x.id === f)?.station
  // AI 先填：走到這一步就看得到填好的草稿，採用了才算
  useEffect(() => { hideSaved() }, [id])
  useEffect(() => { if (edit) fillStep(trip, id) }, [id, trip.plan.length])
  const pend = edit && trip.drafts.some((d) => d.options.length && at(d.field) === id && !ownScreen(d.field))
  /** 出門前還缺的，直接帶過去補 */
  const fix = () => {
    if (!trip.start) return go('pick')
    if (trip.plan.length !== trip.days) return go('daily')
    const left = OPEN_STATIONS.slice(0, -1).find((s) => !['done', 'skipped'].includes(trip.steps[s].status))
    if (left) return go(left)
    document.querySelector('.checks [aria-checked=false]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  return <>
    <nav class="rail" aria-label="六步">{OPEN_STATIONS.map((s) => <button key={s} class={trip.steps[s].status} aria-current={s === id ? 'step' : undefined} aria-label={stationName(trip.template, s)} onClick={() => go(s)}><Icon n={s} size={20} /></button>)}</nav>
    <h1 tabIndex={-1}><small>第 {i + 1} 步</small>{stationName(trip.template, id)}</h1>
    {edit && trip.drafts.some((d) => at(d.field) === id) && <Desk trip={trip} only={id} />}
    {V ? <V trip={trip} edit={edit} goTo={go} /> : <Pick trip={trip} edit={edit} next={() => go(after)} />}
    {(id === 'sights' || (id === 'daily' && query<Status>(trip, 'trip.status').mustLeft > 0)) && <Hopes trip={trip} edit={edit} open />}
    {tip && <p class="tip"><Icon n="hint" size={20} />{tip}</p>}
    {V && <div class="bottom">
      {!edit ? <button class="primary" onClick={() => go(after)}>{after ? '下一步' : '回首頁'}</button>
        : st === 'done' ? <button class="primary" onClick={() => go(after)}><Icon n="check" />好了，{after ? '下一步' : '回首頁'}</button>
        : pend || (id === 'sights' && !trip.spots.length) || (id === 'book' && trip.stops.length > 0 && why.length > 0) ? <button onClick={() => { if (act('station.skip', { station: id })) go(after) }}>先往下，之後再補</button>
        : !why.length ? <button class="primary" onClick={() => { if (act('station.confirm', { station: id })) go(after) }}>這一步好了</button>
        : id === 'ready' ? <button class="primary" onClick={fix}>去補：{why[0]}</button>
        : <button class="primary later" onClick={() => { if (trip.stops.length ? act('station.skip', { station: id }) : true) go(after) }}>先往下，之後再補<small>{why[0]}</small></button>}
    </div>}
  </>
}
const show = (v: unknown): string | null => (v === null || v === undefined || v === '' ? '沒有' : typeof v === 'boolean' ? (v ? '是' : '否') : typeof v === 'number' ? v.toLocaleString('en-US') : typeof v === 'string' && !/^[a-z0-9-]{8,}$/.test(v) ? `「${v.slice(0, 24)}」` : null)
const QUIET = ['ranges', 'steps', 'replies', 'costs', 'checks']
/** 原本是什麼、改成什麼；太複雜的就只說改了什麼。 */
function Was({ l }: { l: Trip['log'][number] }) {
  const c = l.changes.filter((x) => !QUIET.includes(String(x.path[0])))
  const [a, b] = c.length === 1 ? [show(c[0]!.before), show(c[0]!.after)] : [null, null]
  return a && b ? <small class="was">原本{a}，改成{b}</small> : null
}
function History({ trip, close, edit, boss }: { trip: Trip; close: () => void; edit: boolean; boss: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), [to, setTo] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  const undone = new Set(trip.log.map((l) => l.undoes)), me = myId(trip)
  const own = boss ? lastUndoable(trip) : trip.log.findLast((l) => l.who === me && !l.undoes && l.changes.length && !undone.has(l.id))
  const list = trip.log.slice(-80).reverse()
  return <dialog ref={ref} onClose={close}><header><h2><Icon n="log" />改過什麼</h2><button aria-label="關閉" onClick={() => ref.current?.close()}><Icon n="close" /></button></header>
    <p class="hint">每次修改都自動存好了。點一筆，可以復原那一步{boss && '，或整趟回到那時候'}。</p>
    {edit && <button class="wide" disabled={!own} onClick={() => act('trip.undo')}><Icon n="undo" />復原{boss ? '上一步' : '我的上一步'}</button>}
    <details class="more"><summary>為什麼這樣決定{trip.decisions.length > 0 && `（${trip.decisions.length}）`}<Icon n="next" size={18} /></summary>{trip.decisions.map((d) => <div class="why" key={d.id}><b>{d.choice}</b>{d.reason && <span>{d.reason}</span>}{d.rejected && <small>沒選：{d.rejected}</small>}</div>)}{edit && <AddLine label="補一個原因" placeholder="想補再補" onAdd={(choice) => act('decision.add', { station: 'pick', choice })} />}</details>
    <ol>{list.map((l, n) => { const cost = to === l.id ? restoreCost(trip, l.id) : []; return <li key={l.id} class={undone.has(l.id) ? 'undone' : ''}><button class="entry" aria-expanded={to === l.id} disabled={!edit} onClick={() => setTo(to === l.id ? '' : l.id)}><Icon n={l.undoes ? 'undo' : l.action.startsWith('check') ? 'check' : 'log'} size={18} /><span>{l.summary}<small>{l.by}，{new Date(l.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small><Was l={l} /></span></button>
      {to === l.id && <div class="back">{!undone.has(l.id) && !l.undoes && l.changes.length > 0 && (boss || l.who === me) && <button onClick={() => { if (act('trip.undo', { id: l.id })) setTo('') }}><Icon n="undo" size={18} />只復原這一步</button>}
        {boss && n > 0 && cost.length > 0 && <><button onClick={() => { if (act('trip.restore', { to: l.id, version: trip.version })) { setTo(''); toast('回到那時候了，不對還能再復原') } }}><Icon n="clock" size={18} />整趟回到這時候</button><small>之後的修改會一起還原：{cost.map((c) => `${c.by} ${c.n} 個`).join('、')}</small></>}</div>}</li> })}</ol></dialog>
}
/** 從今天往後排，也能挑月份。 */
function Festivals() {
  const [m, setM] = useState<number | null>(null)
  const list = festivalsIn(m, clock().at.slice(0, 10))
  return <><h2>跟著節慶去</h2><div class="months" role="group" aria-label="幾月">{[null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((x) => <button key={x} aria-pressed={m === x} onClick={() => setM(x)}>{x ? `${x} 月` : '接下來'}</button>)}</div>
    {list.length ? <div class="fest" key={m}>{list.map((f) => { const c = festivalCard(f); return <button key={f.id} onClick={() => openFestival(f)}><Scene kind={placeOf(f.place).scene} seed={f.id} look={f.look} /><Where abroad={c.abroad} where={c.where} /><b>{f.name}</b><small>{c.dates}，{f.days} 天</small></button> })}</div> : <p class="hint">這個月還沒有收集到節慶。</p>}</>
}
function Home({ trips, cloud, ai }: { trips: Trip[]; cloud: boolean; ai: boolean }) {
  const [pass, setPass] = useState(code())
  const [tidy, setTidy] = useState(false)
  const [sure, setSure] = useState('')
  const fakes = SIMULATED.filter((x) => !(cloud && pass && (x.local || (x.ai && ai))))
  return <>
    <header class="welcome"><Scene kind="sea" seed="home" /><h1>旅行藍圖</h1><p>第一次去，也能放心出門</p></header>
    <button class="primary wide big" onClick={() => void newTrip()}><Icon n="plus" size={28} />開始一趟旅行</button>
    {cloud && <details class="more passbox" open={!!pass || trips.length > 0}><summary>有測試通行碼？<Icon n="next" size={18} /></summary><label class="field pass"><Icon n="cloud" /><input type="password" autocomplete="off" aria-label="測試通行碼" placeholder="測試通行碼，存到雲端用" value={pass} onInput={(e) => { setPass(e.currentTarget.value); setCode(e.currentTarget.value.trim()) }} /></label></details>}
    {trips.length > 0 && <><h2 class="row">我的旅行<button class="text" aria-pressed={tidy} onClick={() => setTidy(!tidy)}>{tidy ? '好了' : '整理'}</button></h2><div class="tiles">{trips.map((t) => <div key={t.id} class="tile"><button onClick={() => openTrip(t.id)}><Scene kind={sceneOf(t)} seed={t.id} look={lookOf(t)} /><b>{t.name}</b><small>{t.days} 天，{t.members.length} 人{t.example && '，範例'}</small></button>
      {tidy && (sure === t.id ? <button class="danger" onClick={() => void deleteTrip(t.id)}>真的拿掉</button> : <button aria-label={`拿掉${t.name}`} onClick={() => setSure(t.id)}><Icon n="trash" />拿掉</button>)}</div>)}</div></>}
    {cloud && trips.length > 0 && <Devices some={trips.some(isLinked)} />}
    <Festivals />
    <h2>看別人怎麼玩</h2><div class="refs">{EXAMPLES.map((e) => <TripCard key={e.id} example x={{ id: e.id, name: e.name, groups: e.groups, party: { adult: e.party[0]!, elder: e.party[1]!, kid: e.party[2]! }, stops: e.stops.map(([place, name, nights]) => ({ place, name, nights })), plan: e.days, spots: e.spots.map((s) => ({ ...s, type: 'sight' as const, note: '' })) }} onClick={() => openExample(e.id)} />)}</div>
    {cloud && !trips.length && <Devices some={false} />}
    <Habits />
    <Fold title={`還在模擬的 ${fakes.length} 樣`} icon="hint"><ul class="fakes">{fakes.map((x) => <li key={x.what}><b>{x.what}</b><span>{x.now}</span><small>之後：{x.real}</small></li>)}</ul></Fold>
  </>
}
function App() {
  const s = useStore()
  const trip = s.trips.find((t) => t.id === s.current)
  const [at, setAt] = useState<StationId | null>(null)
  const [log, setLog] = useState(false)
  /** 底色跟著這趟的節慶或季節，其他都不變 */
  const mood = s.shared ? moodOfShared(s.shared).look : trip ? moodOf(trip).look : s.festival?.look
  useEffect(() => { document.documentElement.dataset.mood = mood ?? '' }, [mood])
  const [tab, setTab] = useState<Tab>('plan')
  const me = trip?.members.find((m) => m.id === s.as)
  /** 家人先看到簡單的一頁，想一起編才打開整趟。 */
  const [co, setCo] = useState(false)
  const boss = !me, edit = boss || !trip?.settled
  /** 真的用家人的連結打開，不是模擬 */
  const guest = !!me && !!trip && who(trip.id) === me.id
  // 看完家人的手機，回到剛才那一頁
  const was = useRef(s.as)
  useEffect(() => { setAt(null); setTab(was.current && !s.as && trip ? 'people' : 'plan'); setCo(false); was.current = s.as }, [s.current, s.as])
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } scrollTo(0, 0); document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true }) }, [at, co, s.current, s.as, !s.shared, !s.festival])
  if (s.shared || (s.festival && !trip)) return <><main>{s.shared ? <SharedPage x={s.shared} /> : <FestivalPage f={s.festival!} />}</main><p class={`toast ${s.toast ? 'show' : ''}`} role="status">{s.toast}</p></>
  return <>
    {trip && <div class="top"><button aria-label="返回" onClick={() => (me && !co ? (guest ? openTrip(null) : setAs(null)) : at ? setAt(null) : tab !== 'plan' ? setTab('plan') : me ? setCo(false) : openTrip(null))}><Icon n="back" /></button>
      {guest ? <b>{me.name}</b> : me ? <button class="whose" onClick={() => setAs(null)}><Icon n="phone" />{me.name}的手機（模擬），關掉</button> : <b>{at || tab !== 'plan' ? trip.name : ''}</b>}
      {(!me || co) && <button aria-label="改過什麼" onClick={() => setLog(true)}><Icon n="log" /></button>}</div>}
    {trip && <p class={`saved ${s.saved ? 'show' : ''}`} role="status">{s.saved && <><Icon n="check" size={16} /><span>存好了：{s.saved.text}</span>{s.saved.id && edit && <button onClick={() => act('trip.undo', { id: s.saved!.id })}>復原</button>}</>}</p>}
    {s.waiting > 0 && <p class="warn" role="status"><Icon n="cloud" />{s.waiting} 個修改還沒傳上去，連上網會自動傳</p>}
    {s.unsaved && <p class="warn" role="alert"><Icon n="alert" />手機空間不足，剛才的修改沒有存到。先匯出行程。</p>}
    <main>{!trip ? <Home trips={s.trips} cloud={s.cloud} ai={s.ai} /> : me && !co ? <Family key={me.id} trip={trip} me={me} join={() => setCo(true)} /> : at ? <StationView key={at} trip={trip} id={at} edit={edit} go={setAt} /> : <TripHome key={trip.id} trip={trip} go={setAt} edit={edit} boss={boss} tab={tab} setTab={setTab} log={() => setLog(true)} />}</main>
    {s.link && <SendLink {...s.link} />}
    {log && trip && <History trip={trip} edit={edit} boss={boss} close={() => setLog(false)} />}
    <p class={`toast ${s.toast ? 'show' : ''}`} role="status">{s.toast}</p>
  </>
}
render(<App />, document.getElementById('app')!)
