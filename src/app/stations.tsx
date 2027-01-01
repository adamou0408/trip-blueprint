import { WISH_WORD } from '../core/words'
import { alertOf, CARE, CARE_CAT, CARES } from '../core/cares'
import { pickOf, type Board } from '../core/best'
import type { Cell, Row, Versus } from '../core/versus'
import { festivalCard, festivalOf, festivalsAt } from '../core/festivals'
import { monthOf, seasonal } from '../core/wishes'
import { useEffect, useRef, useState } from 'preact/hooks'
import { AGE_NAME, COST_NAME, watchOf } from '../core/actions'
import { borrowed, festivalNear } from '../core/wide'
import { countAges, type Candidate } from '../core/estimate'
import { kmOf, PLACES, placeOf } from '../core/places'
import { findCity, whereIs, type City } from '../core/cities'
import { entryKey } from '../core/entry'
import { kmApart, spotStop } from '../core/legs'
import type { budget } from '../core/status'
import { checksFor, dueOf, isMust, OPEN_STATIONS, prepChecks, stationName, templateOf } from '../core/template'
import type { Age, Care, CareCat, CostKey, Day, DayKind, Item, StationId, Stop, Trip, Wish } from '../core/types'
import { bareStops, type Finding } from '../core/review'
import { EntryCards } from './desk'
import { Icon, Scene, WishArt } from './art'
import { BestOne } from './best'
import { Discuss, openTalks } from './discuss'
import { WorldMap } from './map'
import { Breakdown, Split } from './money'
import { Slots } from './book'
import { Savings } from './saving'
import { Around } from './rides'
import { MealHint, MealPick, Meals } from './eat'
import { act, brainOf, fillAi, isReal, myId, query, toast, useStore } from './store'
import { AddLine, Bar, Card, Checks, COST_COLOR, Fold, guess, mapsLink, span, Stepper, wan } from './ui'

type P = { trip: Trip; edit: boolean; goTo?: (s: StationId) => void }
const SAFE = { home: '本國', grey: '灰色警示', yellow: '黃色警示', orange: '橙色警示' } as const
type Seen = Candidate & { theirs: { name: string; text: string }[] }

/** 事實照樣寫；要注意的才亮黃燈。橙色警示一定亮。 */
function Facts({ c }: { c: Seen }) {
  const p = c.place, on = new Set(c.flags.filter((f) => f.state === 'yes').map((f) => f.care))
  const row = (icon: string, title: string, note: string, tone: string) => <li class={tone}><Icon n={icon} size={22} /><b>{title}</b><small>{note}</small></li>
  return <ul class="facts">
    {row('plane', p.hours ? `飛 ${p.hours[0] === p.hours[1] ? p.hours[0] : p.hours.join('–')} 小時` : '不用飛', c.out ? '超過你選的時間' : kmOf(p.id) ? `從台北直線約 ${kmOf(p.id)!.toLocaleString('en-US')} 公里` : '', c.out || on.has('long') ? 'mid' : '')}
    {row('pass', p.entry === 'apply' ? '要先申請' : p.entry === 'easy' ? '免簽' : '不用辦', p.entryNote, on.has('visa') ? 'mid' : '')}
    {row('shield', SAFE[p.safety], p.safety === 'home' ? '官方警示不含國內' : `${alertOf(p.id)?.by ?? '官方'}：${p.safetyNote}`, p.safety === 'orange' ? 'bad' : on.has('alert') ? 'mid' : '')}
    {row('move', ['', '要開車', '要安排', '好移動'][p.ease]!, p.easeNote, on.has('local') ? 'mid' : '')}
  </ul>
}
const FLY: [number | null, string][] = [[0, '不飛'], [4, '4 小時內'], [6, '6 小時內'], [null, '都可以']]
/** 每個最想要的，這裡有沒有；有來源的點得開。 */
function Fits({ c }: { c: Candidate }) {
  return c.fits.length ? <ul class="fits">{c.fits.map((f) => <li key={f.wish} class={f.ok ? 'yes' : 'no'}><Icon n={f.ok ? 'check' : 'close'} size={18} /><span>{f.text}</span>{f.src && <a href={f.src} target="_blank" rel="noreferrer">來源</a>}</li>)}</ul> : null
}
/** 這趟在這裡要注意的事：先看最要緊的三件，其他照類別收著。 */
function Lights({ c }: { c: Candidate }) {
  const top = c.flags.slice(0, 3), more = c.flags.slice(3)
  const li = (f: Candidate['flags'][number]) => <li key={f.care} class={f.state}><Icon n={CARE_CAT[CARE[f.care].cat].icon} size={18} /><span><b>{CARE[f.care].name}</b>{f.text}</span>{f.src && <a href={f.src.url} target="_blank" rel="noreferrer" aria-label={`${CARE[f.care].name}的來源`}>來源</a>}</li>
  return c.flags.length ? <><ul class="flags">{top.map(li)}</ul>{more.length > 0 && <details class="moreflags"><summary>還有 {more.length} 件<Icon n="next" size={18} /></summary><ul class="flags">{more.map(li)}</ul></details>}</> : null
}
/** 黃燈設定：系統全部會看，人只挑「一定要提醒」或「不用」。 */
function CareSettings({ trip, edit }: P) {
  const me = myId(trip), set = watchOf(trip, me), must = CARES.filter((k) => set[k] === 'must').length, off = CARES.filter((k) => set[k] === 'off').length
  const put = (k: Care, v: 'must' | 'off') => act('trip.setCares', { watch: { [k]: set[k] === v ? 'auto' : v } })
  return <details class="cares"><summary><Icon n="alert" size={20} />黃燈看哪些事？<b>{must || off ? [must && `${must} 件一定提醒`, off && `${off} 件不用`].filter(Boolean).join('、') : '系統幫你看'}</b></summary>
    <p class="fine">跟這趟有關才會亮，不用一件一件設。</p>
    {(Object.keys(CARE_CAT) as CareCat[]).map((cat) => { const list = CARES.filter((k) => CARE[k].cat === cat); return <details key={cat} class="carecat"><summary><Icon n={CARE_CAT[cat].icon} size={22} /><b>{CARE_CAT[cat].name}</b><small>{list.map((k) => CARE[k].name).join('、')}</small></summary>
      {list.map((k) => <div key={k} class="careset"><span>{CARE[k].name}</span>{CARE[k].hard ? <small>一定會提醒，不能關</small> : <div class="seg" role="group" aria-label={CARE[k].name}><button disabled={!edit} aria-pressed={set[k] === 'must'} onClick={() => put(k, 'must')}>一定要</button><button disabled={!edit} aria-pressed={set[k] === 'off'} onClick={() => put(k, 'off')}>不用</button></div>}</div>)}</details> })}
    <p class="fine">每個人可以不一樣。</p>{edit && trip.watch[me] && <button class="text reset" onClick={() => act('trip.setCares', { watch: null })}><Icon n="undo" size={18} />回到預設</button>}</details>
}
function PlaceCard({ c, trip, edit, max, keep }: { c: Seen; trip: Trip; edit: boolean; max: number; keep: () => void }) {
  const { place: p, range: r, parts } = c, n = trip.members.length, fests = festivalsAt([p.id]), on = trip.shortlist.includes(p.id)
  const talks = openTalks(trip, p.id)
  return <article class={`place ${c.tone}`} id="place">
    <Scene kind={p.scene} seed={`c${p.id}`} />
    <h3>{p.name}{trip.stops.some((s) => s.place === p.id) && <em>在路線上</em>}</h3>
    {edit && <button class="also" aria-pressed={on} aria-label={`${on ? '不比' : '留著比'}${p.name}`} onClick={keep}><Icon n={on ? 'check' : 'plus'} size={18} />{on ? '留著比了' : '留著比'}</button>}
    <div class="in">
      <Fits c={c} />
      <Lights c={c} />
      {c.theirs.length > 0 && <p class="theirs">{c.theirs.map((f) => `${f.name}想注意：${f.text}`).join('；')}</p>}
      {r && parts ? <><p class="cost"><b>{span(r)}</b> 元，{n} 人 {trip.days} 天</p><Bar r={r} max={max} mark={trip.cap} /><Split parts={parts} /></> : <p class="cost">花費資料不足，先不估</p>}
      <Facts c={c} />
      {p.season && <p class="fests"><Icon n="sun" size={18} />{p.season}</p>}
      {fests.length > 0 && <p class="fests"><Icon n="main" size={18} />{fests.slice(0, 4).map((f) => `${festivalCard(f).month}${f.name}`).join('、')}</p>}
      {(n > 1 || talks > 0) && <details><summary>討論{p.name}{talks > 0 && `（${talks}）`}</summary><Discuss trip={trip} on={p.id} /></details>}
      <p class="fine">2027-01-01 的草稿，金額是估計，出發前要重查。</p>
    </div>
  </article>
}
/** 留了兩三個才用得到：一張密的對照表。先講結論，點一格看來源。 */
function Compare({ list, trip, edit, go, close }: { list: Seen[]; trip: Trip; edit: boolean; go: (id: string) => void; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), boss = useStore().role === 'planner', me = myId(trip)
  const [ask, setAsk] = useState(Object.keys(trip.votes).length > 0), [who, setWho] = useState<string | null>(null), [at, setAt] = useState<[string, number] | null>(null)
  const best = query<Board>(trip, 'places.best', { places: trip.shortlist })
  const voter = boss ? who : me, v = query<Versus>(trip, 'places.versus'), n = list.length, mine = trip.shortlist.map((id) => list.find((c) => c.place.id === id)!).filter(Boolean)
  const open = at && [...v.groups.flatMap((g) => g.rows), ...v.same].find((r) => r.id === at[0]), cell = open?.cells[at![1]]
  useEffect(() => { ref.current?.showModal() }, [])
  const box = (r: Row, c: Cell, i: number) => { const top = r.best.includes(i), on = at?.[0] === r.id && at[1] === i; return <td key={i} class={`${top ? 'v-best' : ''} ${c.known ? c.warn ? 'v-warn' : '' : 'v-none'}`}><button aria-pressed={on} aria-label={`${mine[i]!.place.name}${r.name}：${c.text}${top ? '，比較好' : ''}`} onClick={() => setAt(on ? null : [r.id, i])}><b>{top && <Icon n="check" size={14} />}{!top && c.warn && <Icon n="alert" size={14} />}{c.text}</b>{c.note && <small>{c.note}</small>}</button></td> }
  const line = (r: Row) => <tr key={r.id}><th scope="row">{r.name}</th>{r.cells.map((c, i) => box(r, c, i))}</tr>
  return <dialog ref={ref} class="compare" onClose={close}><header><h2><Icon n="swap" />比一比</h2><button aria-label="關閉" onClick={() => ref.current?.close()}><Icon n="close" /></button></header>
    <div class="versus">
      <BestOne title="我會選" board={best} icon={() => 'abroad'} />
      {v.says.length > 0 && <ul class="says">{v.says.map((s) => <li key={s.need}><span>{s.need}</span><b>{s.who}</b></li>)}</ul>}
      {!trip.start && edit && <div class="when" role="group" aria-label="大概幾月去"><b>{trip.month ? '幾月去' : '大概幾月去？'}</b>{Array.from({ length: 12 }, (_, i) => i + 1).map((x) => <button key={x} aria-pressed={trip.month === x} onClick={() => act('trip.setBasics', { month: trip.month === x ? null : x })}>{x} 月</button>)}</div>}
      <table style={{ '--n': n }}><thead><tr><th /> {mine.map((c) => { const votes = Object.values(trip.votes).filter((x) => x === c.place.id).length; return <th key={c.place.id} scope="col"><Scene kind={c.place.scene} seed={`x${c.place.id}`} /><span>{c.place.name}{ask && votes > 0 && <em>{votes} 票</em>}</span></th> })}</tr></thead>
        {v.groups.map((g) => <tbody key={g.id}><tr class="cat"><th colSpan={n + 1}><span><Icon n={g.icon} size={18} />{g.name}</span></th></tr>{g.rows.map(line)}</tbody>)}</table>
      {v.same.length > 0 && <details class="samerows"><summary>一樣的 {v.same.length} 項<Icon n="next" size={18} /></summary><dl>{v.same.map((r) => <div key={r.id}><dt>{r.name}</dt><dd>{r.cells[0]!.full}</dd></div>)}</dl></details>}
      {v.blank.length > 0 && <details class="samerows"><summary>還沒查到 {v.blank.length} 項<Icon n="next" size={18} /></summary><p>{v.blank.join('、')}</p><p class="fine">{monthOf(trip) ? '接上真的 AI 就能請它查。' : '在上面選大概幾月去，天氣和人潮就比得出來。'}</p></details>}
      {trip.members.length > 1 && (ask ? <section class="ask"><p class="hint">{boss ? voter ? '他想去哪裡？' : '邀請過的人用自己的手機投；也可以點一個人，幫他投' : '你想去哪裡？'}</p>{boss && <div class="people">{trip.members.map((m) => <button key={m.id} aria-pressed={voter === m.id} class={trip.votes[m.id] ? 'done' : ''} onClick={() => setWho(voter === m.id ? null : m.id)}><Icon n={m.age} size={28} /><span>{m.name}</span></button>)}</div>}
        {voter && <div class="row">{mine.map((c) => <button key={c.place.id} onClick={() => { if (act('place.vote', { member: voter, place: c.place.id })) setWho(null) }}><Icon n="vote" size={18} />投{c.place.name}</button>)}</div>}</section>
        : <button class="wide" onClick={() => setAsk(true)}><Icon n="vote" />問問家人</button>)}
    </div>
    <footer>{open && cell ? <div class="why" role="status"><p><b>{mine[at![1]]!.place.name}・{open.name}</b>{cell.full}</p>{cell.src && <a href={cell.src.url} target="_blank" rel="noreferrer">{cell.src.title}<small>{cell.src.checkedAt.slice(5).split('-').map(Number).join('/')} 查</small></a>}{cell.basis && <small>{cell.basis}</small>}</div> : null}
      <div class="row">{mine.map((c) => <button key={c.place.id} class={c.place.id === best.pick ? 'primary' : ''} onClick={() => { ref.current?.close(); go(c.place.id) }}>就去{c.place.name}</button>)}</div></footer>
  </dialog>
}
/** 路線：一站一站加，城市或國家都可以；順序和幾晚之後再調也行。 */
function RouteCard({ trip, edit }: P) {
  const [many, setMany] = useState<{ text: string; list: City[] } | null>(null), [tidy, setTidy] = useState(false)
  const stops = trip.stops, save = (list: Omit<Stop, 'id'>[]) => act('stops.set', { stops: list }), put = (i: number, x: Partial<Stop>) => save(stops.map((s, k) => (k === i ? { ...s, ...x } : s)))
  const add = (place: string, name: string) => { if (act('stops.add', { place, name })) setMany(null) }
  const ask = (text: string) => { const list = findCity(text), c = PLACES.find((p) => p.name === text.trim()); if (c) add(c.id, c.name); else if (list.length === 1) add(list[0]!.place, list[0]!.name); else setMany({ text: text.trim().slice(0, 60), list }); return true }
  const km = (a: [number, number], b: [number, number]) => Math.round(kmApart(a, b) / 10) * 10, countries = [...new Set(stops.map((s) => entryKey(s.place)))]
  return <Card title={`${trip.days} 天，${stops.length} 站`} icon="route" cls="routecard">
    <div class="nights">{stops.map((s, i) => <i key={s.id} style={{ flex: Math.max(s.nights, 0.4), background: TONES[i % 6] }}>{s.nights}</i>)}</div>
    <ol>{stops.map((s, i) => { const far = i ? km(whereIs(stops[i - 1]!), whereIs(s)) : 0; return <li key={s.id}>
      {i > 0 && <p class="leg"><Icon n={entryKey(stops[i - 1]!.place) !== entryKey(s.place) && far > 500 ? 'plane' : 'move'} size={16} />{far ? `直線約 ${far.toLocaleString('en-US')} 公里` : '很近'}</p>}
      <fieldset class="stop" disabled={!edit} style={{ '--c': TONES[i % 6] }}><i>{i + 1}</i>
        <input aria-label={`第 ${i + 1} 站`} maxLength={60} value={s.name} onChange={(e) => { const name = e.currentTarget.value.trim() || s.name, c = findCity(name).find((x) => x.place === s.place); put(i, { name, at: c?.at }) }} />
        <button aria-label={`${s.name}少一晚`} disabled={!edit || !s.nights} onClick={() => put(i, { nights: s.nights - 1 })}><Icon n="minus" /></button><b>{s.nights} 晚</b><button aria-label={`${s.name}多一晚`} onClick={() => put(i, { nights: s.nights + 1 })}><Icon n="plus" /></button>
        {stops.length > 1 && edit && tidy && <span class="order">{i > 0 && <button aria-label={`${s.name}往前`} onClick={() => save(stops.map((x, k) => (k === i - 1 ? s : k === i ? stops[i - 1]! : x)))}><Icon n="up" size={18} />往前</button>}<button aria-label={`拿掉${s.name}`} onClick={() => save(stops.filter((x) => x !== s))}><Icon n="close" size={18} />拿掉</button></span>}</fieldset></li> })}</ol>
    {countries.length > 1 && <p class="fine">機票先用最遠那一國的來回估，國和國之間的票還沒算。</p>}
    {stops.some((s) => s.place === 'other') && <p class="warn"><Icon n="alert" size={18} /><span>{stops.filter((s) => s.place === 'other').map((s) => s.name).join('、')}還沒有資料，花費先不估；入境和警示請看<a href="https://www.boca.gov.tw/" target="_blank" rel="noreferrer">領事事務局</a></span></p>}
    {edit && stops.length > 1 && <button class="text" aria-expanded={tidy} onClick={() => setTidy(!tidy)}>{tidy ? '排好了' : '調整順序或拿掉'}</button>}
    {edit && <AddLine label="加一站" draft="stop" placeholder="城市或國家，例如京都" onAdd={ask} />}
    {many && <div class="which" role="status"><p><b>{many.list.length ? `你說的「${many.text}」是哪一個？` : `「${many.text}」在哪一國？`}</b></p><div class="chips">{many.list.length ? many.list.map((c) => <button key={c.place + c.name} onClick={() => add(c.place, c.name)}>{c.hint ?? `${placeOf(c.place).name}的${c.name}`}</button>) : PLACES.map((p) => <button key={p.id} onClick={() => add(p.id, many.text)}>{p.name}</button>).concat(<button key="other" onClick={() => add('other', many.text)}>其他國家</button>)}</div><button class="text" onClick={() => setMany(null)}>先不加</button></div>}
  </Card>
}
function When({ trip, edit }: P) {
  const fests = festivalsAt([...new Set(trip.stops.map((s) => s.place))]).filter((f) => festivalNear(f, trip))
  return <Card title="哪天出發" icon="daily"><input type="date" disabled={!edit} aria-label="出發日" value={trip.start} onChange={(e) => act('trip.setStart', { start: e.currentTarget.value })} />{!trip.start && <p class="hint">還不知道可以先空著</p>}
    {edit && fests.length > 0 && <details class="more"><summary>跟著節慶去<Icon n="next" size={18} /></summary><div class="chips">{fests.map((f) => <button key={f.id} aria-pressed={festivalOf(trip)?.id === f.id} onClick={() => act('trip.setStart', { start: f.from })}>{f.name}<small>{festivalCard(f).dates}</small></button>)}</div></details>}</Card>
}
const MONTHS = [11, 12, 1, 2, 3, 4, 7]
/** 這一頁只有三樣：想要什麼、世界地圖、一個按鈕。 */
export function Pick({ trip, edit, next }: P & { next: () => void }) {
  const n = countAges(trip.members)
  const list = query<Seen[]>(trip, 'places.compare'), loose = query<{ wish?: Wish; n: number }[]>(trip, 'places.relax')
  const max = Math.max(1, ...list.map((c) => c.range?.[1] ?? 0))
  const set = (k: Age) => (v: number) => act('trip.setBasics', { [k]: v })
  const short = trip.shortlist, chosen = trip.stops[0]?.place ?? null
  const [look, setLook] = useState<string | null>(null), [vs, setVs] = useState(false)
  const at = list.find((c) => c.place.id === look)
  const fits = list.filter((c) => c.match === 'all'), some = list.filter((c) => c.match === 'some'), no = list.filter((c) => c.match === 'none')
  const season = seasonal(trip.wishes), best = chosen ? null : query<Board>(trip, 'places.best'), top = best?.pick || null, [all, setAll] = useState(false)
  const keep = (id: string) => { const on = short.includes(id); if (!on && short.length === 3) return toast('最多比三個，先拿掉一個'); act('place.shortlist', { places: on ? short.filter((x) => x !== id) : [...short, id] }) }
  const see = (id: string) => { setLook(id); requestAnimationFrame(() => document.getElementById('place')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }
  const sure = () => { if (edit && trip.steps.pick.status !== 'done') act('station.confirm', { station: 'pick' }) }
  // 台灣常常最省；想出國的人，一樣只推薦一個
  const out = top === 'taiwan' && trip.maxHours !== 0 ? query<Board>(trip, 'places.best', { places: list.map((c) => c.place.id).filter((p) => p !== 'taiwan') }) : null, abroad = out && pickOf(out)
  const back = () => { setLook(null); requestAnimationFrame(() => document.getElementById('world')?.scrollIntoView({ block: 'start', behavior: 'smooth' })) }
  const go = (id: string) => { if (act('place.choose', { place: id })) { sure(); back() } }
  const more = (id: string) => { if (act('stops.add', { place: id })) back() }
  const done = () => { sure(); next() }
  const one = look ?? (short.length === 1 ? short[0]! : null), visit = trip.stops.some((s) => s.place === one)
  const cand = (c: Seen) => { const p = c.place; return <button key={p.id} class={`cand ${c.match === 'none' ? 'out' : c.tone} ${at === c ? 'at' : ''}`} onClick={() => see(p.id)} aria-label={`看${p.name}`}><Scene kind={p.scene} seed={`m${p.id}`} /><b>{p.name}{short.includes(p.id) && <Icon n="check" size={18} />}</b><small>{c.range ? span(c.range) : '先不估'}</small><small>{p.hours ? `飛 ${p.hours[0]} 時起` : '不用飛'}</small>{c.match !== 'all' && c.warn[0] && <small class="lack">{c.match === 'none' && c.out ? c.warn.at(-1) : c.warn[0]}</small>}</button> }
  return <>
    <Card title="誰去、幾天" icon="needs"><fieldset disabled={!edit} class="three">
      {(['adult', 'elder', 'kid'] as Age[]).map((k) => <Stepper key={k} icon={k} label={AGE_NAME[k]} value={n[k]} min={k !== 'kid' && n.adult + n.elder === 1 && n[k] === 1 ? 1 : 0} max={20} onChange={set(k)} />)}
    </fieldset>
      <label class="days"><b>{trip.days} 天</b><input type="range" min={1} max={21} value={trip.days} disabled={!edit} aria-label="幾天" onChange={(e) => act('trip.setBasics', { days: +e.currentTarget.value })} /></label>{edit && trip.days !== 5 && <button class="text reset" onClick={() => act('trip.setBasics', { days: 5 })}><Icon n="undo" size={18} />預設是 5 天</button>}</Card>
    <Card title="最想要，可以選三個" icon="sights"><div class="three pics">
      {(Object.keys(WISH_WORD) as Wish[]).map((w) => { const on = trip.wishes.includes(w); return <button key={w} disabled={!edit} aria-pressed={on} onClick={() => (!on && trip.wishes.length === 3 ? toast('最多選三個，先拿掉一個') : act('trip.setBasics', { wishes: on ? trip.wishes.filter((x) => x !== w) : [...trip.wishes, w] }))}><WishArt kind={w} /><span>{WISH_WORD[w]}</span></button> })}
    </div>
      {season.length > 0 && (trip.start ? <p class="hint">照 {monthOf(trip)} 月出發來看{WISH_WORD[season[0]!]}</p> : <><p class="hint">{WISH_WORD[season[0]!]}要看月份，大概幾月去？</p><div class="chips months">{MONTHS.map((m) => <button key={m} disabled={!edit} aria-pressed={trip.month === m} onClick={() => act('trip.setBasics', { month: trip.month === m ? null : m })}>{m} 月</button>)}</div></>)}</Card>
    <Card title="去哪裡" icon="abroad" cls="where-to">
      {best && top && <div class="bestplace"><Scene kind={placeOf(top).scene} seed={`b${top}`} /><BestOne title="推薦你們去" board={best} icon={() => 'abroad'} choose={edit ? (o) => go(o.id) : undefined} />{abroad && edit && <button class="goabroad" onClick={() => go(abroad.id)}><Icon n="plane" size={22} /><span><b>想出國，就去{abroad.name}</b><small>{abroad.why}</small></span><Icon n="next" size={18} /></button>}</div>}
      <div class="seg fly" role="group" aria-label="最多飛多久">{FLY.map(([h, t]) => <button key={t} disabled={!edit} aria-pressed={trip.maxHours === h} onClick={() => act('trip.setCares', { maxHours: h })}>{t}</button>)}</div>
      <WorldMap key={String(trip.maxHours)} list={list} at={look ?? ''} pick={see} near={trip.maxHours !== null} stops={trip.stops} />
      {at && <PlaceCard key={at.place.id} c={at} trip={trip} edit={edit} max={max} keep={() => keep(at.place.id)} />}
      {chosen && <p class="hint">想多去一個地方，點地圖或下面打字加</p>}
      {!chosen && !fits.length && <div class="relax"><p><b>沒有全部符合的地方</b></p>{edit && loose.slice(0, 2).map((x) => <button key={x.wish ?? 'fly'} onClick={() => (x.wish ? act('trip.setBasics', { wishes: trip.wishes.filter((w) => w !== x.wish) }) : act('trip.setCares', { maxHours: null }))}>{x.wish ? `不要${WISH_WORD[x.wish]}` : '飛多久都可以'}，就有 {x.n} 個</button>)}</div>}
      {!chosen && <details class="cares mypick" open={all} onToggle={(e) => setAll(e.currentTarget.open)}><summary><Icon n="pick" size={20} />自己挑、留著比<b>{trip.wishes.length || trip.maxHours !== null ? `符合 ${fits.length} 個` : `${list.length} 個地方`}</b></summary>
        {fits.length > 0 && <div class="cands">{fits.map(cand)}</div>}
        {some.length > 0 && <><p class="hint pickhint"><b>少一兩樣 {some.length} 個</b></p><div class="cands">{some.map(cand)}</div></>}
        {no.length > 0 && <div class="unfit"><p class="hint pickhint"><b>這次不適合 {no.length} 個</b></p><div class="cands">{no.map(cand)}</div></div>}</details>}
      <CareSettings trip={trip} edit={edit} />
    </Card>
    {chosen && <><RouteCard trip={trip} edit={edit} /><When trip={trip} edit={edit} /><Money trip={trip} edit={edit} cap /><Savings trip={trip} edit={edit} /></>}
    <div class="bottom">{!edit ? <button class="primary" onClick={next}>下一步</button>
      : chosen && one && !visit ? <><button class="primary" onClick={() => more(one)}><Icon n="plus" />路線加上{placeOf(one).name}</button><button onClick={() => go(one)}>只去這裡</button></>
      : chosen ? <button class="primary" onClick={done}>下一步</button>
      : short.length > 1 ? <button class="primary" onClick={() => setVs(true)}><Icon n="swap" />比一比（{short.length} 個）</button>
      : one ? <button class="primary" onClick={() => go(one)}>就去{placeOf(one).name}</button>
      : top ? <button class="primary" onClick={() => go(top)}><Icon n="check" />就去{placeOf(top).name}</button>
      : <button class="primary" onClick={() => document.getElementById('world')?.scrollIntoView({ block: 'center', behavior: 'smooth' })}><Icon n="pick" />點地圖選一個地方</button>}</div>
    {vs && <Compare list={list.filter((c) => short.includes(c.place.id))} trip={trip} edit={edit} go={go} close={() => setVs(false)} />}
  </>
}

/** 名字存進資料，旁邊短字給畫面。過敏和用藥要本人說，不猜。 */
const NEEDS: [string, string, string][] = [['走不久', '少走路', 'walk'], ['要午睡', '午睡', 'nap'], ['怕曬', '怕曬', 'sun'], ['會暈車', '暈車', 'sick'], ['吃素', '吃素', 'leafy'], ['會過敏', '過敏', 'nut'], ['要推車', '推車', 'pram'], ['要固定吃藥', '吃藥', 'pill']]
/** 一個人一列，點亮就是有；細節點名字才打開。 */
export function Needs({ trip, edit }: P) {
  const [who, setWho] = useState<string | null>(null)
  const guess = trip.members.some((m) => m.guessed?.length)
  return <>
    <Card title="每個人需要什麼" icon="needs" cls="needs">
      <p class="hint">{guess ? '虛線是先幫你猜的，不對就點掉' : '沒有特別需要就不用管'}</p>
      {trip.members.map((m) => { const more = m.needs.filter((x) => !NEEDS.some(([k]) => k === x)), put = (x: string) => act('member.update', { member: m.id, needs: m.needs.includes(x) ? m.needs.filter((y) => y !== x) : [...m.needs, x] }); return <section key={m.id} class="one">
        <button class="who" aria-expanded={who === m.id} onClick={() => setWho(who === m.id ? null : m.id)}><Icon n={m.age} size={26} /><b>{m.name}</b><small>{who === m.id ? '好了' : '加需求'}</small></button>
        {(who === m.id || NEEDS.some(([k]) => m.needs.includes(k))) && <fieldset disabled={!edit} aria-label={m.name}>{NEEDS.filter(([k]) => who === m.id || m.needs.includes(k)).map(([k, t, i]) => <button key={k} aria-pressed={m.needs.includes(k)} aria-label={`${m.name}${k}${m.guessed?.includes(k) ? '，猜的' : ''}`} class={m.guessed?.includes(k) ? 'guess' : ''} onClick={() => put(k)}><Icon n={i} size={22} />{t}</button>)}</fieldset>}
        {(who === m.id || more.length > 0) && <div class="detail">{more.length > 0 && <div class="chips">{more.map((x) => <button key={x} aria-pressed disabled={!edit} onClick={() => put(x)}>{x}</button>)}</div>}
          {who === m.id && edit && <><input class="name" aria-label={`${m.name}的稱呼`} maxLength={60} value={m.name} onChange={(e) => act('member.update', { member: m.id, name: e.currentTarget.value.trim() || m.name })} /><AddLine label={`補充${m.name}的需求`} draft={`need${m.id}`} placeholder="還有什麼要注意" onAdd={(x) => m.needs.includes(x) || put(x)} /><p class="fine">用稱呼就好，不要填證件號碼。</p></>}</div>}
      </section> })}
    </Card>
    <EntryCards trip={trip} edit={edit} />
    <Fold title="這趟有什麼狀況" icon="route"><div class="groups">{templateOf(trip.template).groups.map((g) => { const on = trip.groups.includes(g.id); return <button key={g.id} disabled={!edit} aria-pressed={on} onClick={() => act('groups.set', { groups: on ? trip.groups.filter((x) => x !== g.id) : [...trip.groups, g.id] })}><Icon n={g.id} size={30} /><span>{g.name}</span></button> })}</div></Fold>
  </>
}

const TONES = ['var(--sea)', 'var(--coral)', 'var(--violet)', 'var(--leaf)', 'var(--blue)', 'var(--sun)']
const VERDICT = { ok: ['夠用', 'ok'], tight: ['可能超過', 'mid'], over: ['最低也超過', 'bad'] } as const
export function Money({ trip, edit = false, cap = false }: { trip: Trip; edit?: boolean; cap?: boolean }) {
  const b = query<ReturnType<typeof budget>>(trip, 'trip.budget')
  if (!b.range[1]) return <Card title="花多少" icon="coin"><p class="hint">{trip.stops.length ? '有一站還沒有花費資料，先不估' : '選好地方就會估'}</p></Card>
  const max = Math.max(b.cap ?? 0, ...b.history.map((h) => h.range[1]), b.range[1])
  return (
    <Card title="花多少" icon="coin">
      <p class="cost big"><b>{span(b.range)}</b> 元{b.verdict && <em class={VERDICT[b.verdict][1]}>{VERDICT[b.verdict][0]}</em>}</p>
      <div class="funnel">{b.history.slice(-4).map((h, i, a) => <div key={h.at + i}><span>{stationName(trip.template, h.station)}</span><Bar r={h.range} max={max} mark={b.cap} color={i === a.length - 1 ? 'var(--sea)' : 'var(--line2)'} /></div>)}</div>
      {cap && <label class="field"><span>上限，可不填</span><input type="number" inputMode="numeric" min={0} step={1000} disabled={!edit} value={trip.cap ?? ''} onChange={(e) => act('cap.set', { cap: e.currentTarget.value === '' ? null : +e.currentTarget.value })} /></label>}
      {borrowed(trip) && <p class="hint">{borrowed(trip)}</p>}
      {b.planned > 0 && <p class="hint">行程排出 {wan(b.planned)} 元</p>}
      <details class="more"><summary>食衣住行各多少<Icon n="next" size={18} /></summary><Breakdown trip={trip} edit={edit} /></details>
    </Card>
  )
}

const STATUS = [['checked', '已查價'], ['booked', '已訂']] as const
function CostForm({ trip, k, edit }: P & { k: CostKey }) {
  const c = trip.costs[k]
  const [low, setLow] = useState(c && c.status !== 'estimate' ? String(c.range[0]) : '')
  const save = (status: 'checked' | 'booked') => { if (low === '' || +low < 0) return toast('先填金額'); act('cost.set', { key: k, low: +low, status }) }
  return (
    <div class="costrow" style={{ '--c': COST_COLOR[k] }}>
      <Icon n={k} size={28} /><div><b>{COST_NAME[k]}</b><span>{c ? `${span(c.range)} 元` : '還沒有'}</span></div>
      <fieldset disabled={!edit}><input type="number" inputMode="numeric" min={0} placeholder="金額" aria-label={`${COST_NAME[k]}金額`} value={low} onInput={(e) => setLow(e.currentTarget.value)} />
        <div class="seg">{STATUS.map(([s, t]) => <button key={s} aria-pressed={c?.status === s} onClick={() => save(s)}>{t}</button>)}</div></fieldset>
    </div>
  )
}
export function Book({ trip, edit }: P) {
  const [d, setD] = useState('')
  return <>
    <Slots trip={trip} edit={edit} />
    <Around trip={trip} edit={edit} />
    <Savings trip={trip} edit={edit} />
    <Fold title="直接填總額" icon="coin">{(['move', 'stay', 'food', 'wear', 'ticket', 'other'] as CostKey[]).map((k) => <CostForm key={k} trip={trip} edit={edit} k={k} />)}</Fold>
    <Money trip={trip} edit={edit} />
    <Card title="期限" icon="bell">
      {trip.deadlines.map((x) => <div class="due" key={x.id}><time>{x.date.slice(5).replace('-', '/')}</time><span>{x.title}{x.ifMissed && <small>錯過：{x.ifMissed}</small>}</span>{edit && <button aria-label={`拿掉${x.title}`} onClick={() => act('deadline.remove', { id: x.id })}><Icon n="close" /></button>}</div>)}
      {edit && <><input type="date" aria-label="期限日期" value={d} onInput={(e) => setD(e.currentTarget.value)} /><AddLine label="加期限" placeholder="例如：免費取消" onAdd={(title) => { if (!d) { toast('先選日期'); return false } return act('deadline.add', { title, date: d }) }} /></>}
    </Card>
  </>
}

export function Sights({ trip, edit }: P) {
  const [type, setType] = useState<'sight' | 'food'>('sight')
  const where = trip.stops[0]?.name ?? ''
  const col = (kind: 'must' | 'maybe', title: string) => (
    <div class={`col ${kind}`}><h3>{title}</h3>
      {trip.spots.filter((s) => s.kind === kind).map((s) => (
        <div class="spot" key={s.id}>
          <b><Icon n={s.type === 'food' ? 'food' : 'sights'} size={18} />{s.name}</b>
          {trip.stops.length > 1 && <select aria-label={`${s.name}在哪一站`} disabled={!edit} value={trip.stops[spotStop(trip, s) ?? -1]?.name ?? ''} onChange={(e) => act('spot.update', { id: s.id, near: e.currentTarget.value })}><option value="" disabled>在哪一站？</option>{[...new Set(trip.stops.map((x) => x.name))].map((x) => <option key={x}>{x}</option>)}</select>}
          <div>
            <button disabled={!edit} aria-label={`${s.name}換到${kind === 'must' ? '備選' : '必去'}`} onClick={() => act('spot.update', { id: s.id, kind: kind === 'must' ? 'maybe' : 'must' })}><Icon n="swap" size={18} /></button>
            <button disabled={!edit} aria-pressed={s.rain} aria-label={`${s.name}下雨也能去`} onClick={() => act('spot.update', { id: s.id, rain: !s.rain })}><Icon n="umbrella" size={18} /></button>
            <a href={mapsLink(`${s.name} ${where}`)} target="_blank" rel="noreferrer" aria-label={`在 Google 地圖看${s.name}的評論`}><Icon n="map" size={18} /></a>
            {edit && <button aria-label={`拿掉${s.name}`} onClick={() => act('spot.remove', { id: s.id })}><Icon n="close" size={18} /></button>}
          </div>
        </div>
      ))}</div>
  )
  return <Card title="想去哪" icon="sights">
    <div class="legend"><span><Icon n="umbrella" size={16} />雨天可</span><span><Icon n="map" size={16} />看評論</span></div>
    <div class="cols">{col('must', '必去')}{col('maybe', '備選')}</div>
    {edit && <><div class="seg"><button aria-pressed={type === 'sight'} onClick={() => setType('sight')}><Icon n="sights" size={18} />景點</button><button aria-pressed={type === 'food'} onClick={() => setType('food')}><Icon n="food" size={18} />餐廳</button></div>
      <AddLine draft="spot" label={type === 'food' ? '加餐廳' : '加景點'} placeholder="名稱" onAdd={(name) => act('spot.add', { name, type, kind: trip.spots.filter((s) => s.kind === 'must').length < 4 ? 'must' : 'maybe' })} /></>}
  </Card>
}

const KIND: Record<DayKind, string> = { move: '移動', main: '重點', easy: '輕鬆', rest: '休息' }
export function Daily({ trip, edit, goTo }: P) {
  const [at, setAt] = useState(0)
  const day = trip.plan[Math.min(at, trip.plan.length - 1)]
  const i = day ? trip.plan.indexOf(day) : 0
  const date = (n: number) => { if (!trip.start) return ''; const d = new Date(`${trip.start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}` }
  return <>
    {trip.plan.length < trip.days && edit && !trip.drafts.some((d) => d.field === 'plan' && d.options.length) && <button class="primary wide" disabled={!trip.stops.length} onClick={() => act('plan.scaffold')}><Icon n="daily" />先幫我排{trip.plan.length ? `剩下 ${trip.days - trip.plan.length} 天` : '一版'}</button>}
    {trip.plan.length > trip.days && <p class="warn"><Icon n="alert" />多了 {trip.plan.length - trip.days} 天，拿掉或改天數</p>}
    {day && <>
      <div class="days" role="tablist">{trip.plan.map((d, n) => <button key={d.id} role="tab" aria-selected={n === i} class={d.kind} onClick={() => setAt(n)}><small>{date(n) || `第`}</small><b>{n + 1}</b><Icon n={d.kind} size={18} /></button>)}</div>
      {edit && <Meals trip={trip} go={setAt} />}
      <Bare trip={trip} edit={edit} goTo={goTo} />
      <Smooth trip={trip} edit={edit} go={setAt} />
      <DayView key={day.id} trip={trip} day={day} n={i} edit={edit} go={setAt} />
    </>}
  </>
}
const FIND_ICON: Record<Finding['kind'], string> = { town: 'alert', go: 'move', closed: 'close', far: 'move', rush: 'clock', clash: 'swap', rest: 'nap', meal: 'food', rain: 'umbrella', full: 'rest', none: 'sights' }
/** 沒有景點的那幾站照實說，帶去找。 */
function Bare({ trip, edit, goTo }: P) {
  const names = [...new Set(bareStops(trip).map((k) => trip.stops[k]!.name))], brain = brainOf(trip), live = isReal(brain)
  if (!names.length) return null
  return <div class="bare"><p><Icon n="sights" size={20} />{names.slice(0, 3).join('、')}{names.length > 3 && `等 ${names.length} 站`}還沒有景點</p>{edit && <button disabled={!!brain?.running} onClick={() => (live ? void fillAi(trip, 'spots') : goTo?.('sights'))}>{live ? (brain?.running ? 'Claude 正在找' : 'AI 找景點') : '去加景點'}</button>}</div>
}
/** 哪裡不順、怎麼改，一次改好；不想改的點掉。 */
function Smooth({ trip, edit, go }: P & { go: (n: number) => void }) {
  const { list: all, gaps } = query<{ list: Finding[]; gaps: string[] }>(trip, 'plan.review'), list = all.filter((f) => f.kind !== 'none'), [skip, setSkip] = useState<string[]>([])
  const fixable = list.filter((f) => f.fix), on = fixable.filter((f) => !skip.includes(f.id))
  const note = gaps.length > 0 && <p class="fine">還沒有{gaps.join('、')}的資料，這些看不出來。</p>
  if (!list.length && all.length) return null
  if (!list.length) return <p class={`smooth ${gaps.length ? '' : 'ok'}`}><Icon n={gaps.length ? 'hint' : 'check'} size={20} /><span>{gaps.length ? '看得出來的都順' : '時間排得順'}{note}</span></p>
  return <details class="smoothcard"><summary><Icon n={FIND_ICON[list[0]!.kind]} size={20} /><span>{list[0]!.text}{list.length > 1 && `，還有 ${list.length - 1} 個地方可以更順`}</span><Icon n="next" size={18} /></summary>
    <ul>{list.map((f) => { const yes = !!f.fix && !skip.includes(f.id); return <li key={f.id} class={yes ? 'on' : ''}><button class="dayno" aria-label={`看第 ${f.day + 1} 天`} onClick={() => go(f.day)}><small>第</small><b>{f.day + 1}</b><small>天</small></button><div><span><Icon n={FIND_ICON[f.kind]} size={18} />{f.text}</span>{f.fix ? <small>改成：{f.fix.label}</small> : <small>{f.kind === 'rush' || f.kind === 'full' ? '別天也放不下，要不要拿掉一個？' : '要你自己決定'}</small>}</div>{f.fix && edit && <button class="tick" role="switch" aria-checked={yes} aria-label={f.fix.label} onClick={() => setSkip(yes ? [...skip, f.id] : skip.filter((x) => x !== f.id))}><span>{yes && <Icon n="check" size={18} />}</span></button>}</li> })}</ul>
    {edit && on.length > 0 && <button class="primary wide" onClick={() => act('plan.fix', { ids: on.map((f) => f.id) })}><Icon n="check" />幫我改這 {on.length} 件</button>}{note}</details>
}
function DayView({ trip, day, n, edit, go }: P & { day: Day; n: number; go: (n: number) => void }) {
  const [time, setTime] = useState('10:00')
  const left = query<{ name: string; must: boolean }[]>(trip, 'plan.unplaced')
  return <Card cls={`day ${day.kind}`}>
    <fieldset disabled={!edit}>
      <input class="title" aria-label="這天的主題" maxLength={60} value={day.title} onChange={(e) => act('day.update', { id: day.id, title: e.currentTarget.value.trim() || day.title })} />
      <div class="seg kinds">{(Object.keys(KIND) as DayKind[]).map((k) => <button key={k} class={k} aria-pressed={day.kind === k} onClick={() => act('day.update', { id: day.id, kind: k })}><Icon n={k} size={18} />{KIND[k]}</button>)}</div>
    </fieldset>
    {day.note && <p class="hint">{day.note}</p>}
    <ol class="line">{day.items.map((i) => <ItemView key={i.id} trip={trip} item={i} edit={edit} where={trip.stops[0]?.name ?? ''} />)}</ol>
    {edit && left.length > 0 && <><p class="hint">還沒排進去，點一下排在 {time}</p><div class="chips left">{left.slice(0, 12).map((x) => <button key={x.name} class={x.must ? 'must' : ''} onClick={() => act('item.add', { day: day.id, time, title: x.name })}>{x.must && <Icon n="heart" size={18} />}{x.name}</button>)}</div></>}
    {edit && <><div class="addtime"><input type="time" aria-label="幾點" value={time} onInput={(e) => setTime(e.currentTarget.value)} /><AddLine label="加一件事" draft={`item${day.id}`} placeholder="做什麼" onAdd={(title) => act('item.add', { day: day.id, time, title })} /></div>
      <div class="tools"><button disabled={n === 0} onClick={() => { if (act('day.swap', { a: day.id, b: trip.plan[n - 1]!.id })) go(n - 1) }}><Icon n="back" />往前</button><button disabled={n === trip.plan.length - 1} onClick={() => { if (act('day.swap', { a: day.id, b: trip.plan[n + 1]!.id })) go(n + 1) }}>往後<Icon n="next" /></button><button onClick={() => act('day.remove', { id: day.id })}><Icon n="trash" />拿掉這天</button></div></>}
    <details class="more"><summary>討論這一天{openTalks(trip, day.id) > 0 && `（${openTalks(trip, day.id)}）`}<Icon n="next" size={18} /></summary><Discuss trip={trip} on={day.id} /></details>
  </Card>
}
function ItemView({ trip, item: i, edit, where }: { trip: Trip; item: Item; edit: boolean; where: string }) {
  const money = Object.values(i.cost).reduce((a, b) => a + (b ?? 0), 0)
  const icon = guess(i.title)
  return <li class={icon}>
    <span class="dot"><Icon n={icon} size={20} /></span>
    <details><summary><time>{i.time}</time><b>{i.title}<MealHint trip={trip} item={i.id} /></b>{i.fixed && <em class="ok">已訂</em>}</summary>
      <MealPick trip={trip} item={i.id} edit={edit} />
      {i.why && <p>{i.why}</p>}
      {(i.prep.length > 0 || i.onDay.length > 0) && <ul>{i.prep.map((p) => <li key={p}><Icon n="ready" size={16} />{p}</li>)}{i.onDay.map((p) => <li key={p}><Icon n="bell" size={16} />{p}</li>)}</ul>}
      {money > 0 && <p class="hint">{wan(money)} 元</p>}
      {i.backup && <p class="backup"><Icon n="umbrella" size={18} />{i.backup}</p>}
      <div class="tools"><a href={mapsLink(`${i.title} ${where}`)} target="_blank" rel="noreferrer"><Icon n="map" />地圖</a>
        {edit && <><button onClick={() => act('item.update', { id: i.id, fixed: !i.fixed })}><Icon n="book" />{i.fixed ? '解除已訂' : '已訂'}</button>{i.backup && !i.fixed && <button onClick={() => act('item.useBackup', { id: i.id })}><Icon n="swap" />換備案</button>}<button aria-label={`拿掉${i.title}`} onClick={() => act('item.remove', { id: i.id })}><Icon n="trash" /></button></>}</div>
    </details>
  </li>
}

/** 漏了就走不成的事集中在這裡，寫清楚什麼時候前要做好；其他只是看一眼。 */
export function Ready({ trip, edit }: P) {
  const prep = prepChecks(trip)
  const days = trip.plan.map((d, n) => ({ d, n, list: prep.filter((p) => p.day === n) })).filter((x) => x.list.length)
  const all = OPEN_STATIONS.flatMap((s) => checksFor(trip, s))
  const must = all.filter(isMust).map((c) => ({ ...c, due: dueOf(trip, c.id) })), rest = all.filter((c) => !isMust(c))
  const left = prep.filter((c) => !trip.checks[c.id]).length
  return <>
    <EntryCards trip={trip} edit={edit} />
    {must.length > 0 && <Card title="漏了就走不成" icon="alert"><p class="hint">做好一件勾一件，不用一次做完</p><Checks trip={trip} list={must} /></Card>}
    {days.length > 0 && <Fold title={`每天的準備，還有 ${left} 件`} icon="daily">{days.map(({ d, n, list }) => <details key={d.id} class="prep"><summary><b class={`num ${d.kind}`}>{n + 1}</b>{d.title}<span class="mid">{list.filter((c) => !trip.checks[c.id]).length || <Icon n="check" size={18} />}</span></summary><Checks trip={trip} list={list} /></details>)}</Fold>}
    {rest.length > 0 && <Fold title="看一眼就好，不用勾" icon="hint"><ul class="plainlist">{rest.map((c) => <li key={c.id}>{c.text}</li>)}</ul></Fold>}
  </>
}
