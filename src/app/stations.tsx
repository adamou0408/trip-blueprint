import { WISH_WORD } from '../core/words'
import { festivalCard, festivalOf, festivalsAt } from '../core/festivals'
import { useState } from 'preact/hooks'
import { AGE_NAME, COST_NAME } from '../core/actions'
import { countAges, type Candidate } from '../core/estimate'
import { PLACES, placeOf, type Place } from '../core/places'
import type { budget } from '../core/status'
import { checksFor, OPEN_STATIONS, prepChecks, templateOf } from '../core/template'
import type { Age, CostKey, Day, DayKind, Item, StationId, Trip, Wish } from '../core/types'
import { Icon, Scene, WishArt } from './art'
import { act, query, toast } from './store'
import { AddLine, Bar, Card, Checks, COST_COLOR, Fold, guess, mapsLink, span, Stepper, wan } from './ui'

type P = { trip: Trip; edit: boolean }
const SAFE = { home: ['本國', 'ok'], grey: ['灰色警示', 'ok'], yellow: ['黃色警示', 'mid'], orange: ['橙色警示', 'bad'] } as const

function Facts({ p }: { p: Place }) {
  const [tone, ease] = [['', 'bad', 'mid', 'ok'][p.ease], ['', '要開車', '要安排', '好移動'][p.ease]]
  return (
    <ul class="facts">
      <li><Icon n="plane" size={18} />{p.hours ? `${p.hours[0] === p.hours[1] ? p.hours[0] : p.hours.join('–')} 時` : '不用飛'}</li>
      <li class={p.entry === 'apply' ? 'mid' : 'ok'}><Icon n="pass" size={18} />{p.entry === 'apply' ? '要申請' : p.entry === 'easy' ? '免簽' : '不用辦'}</li>
      <li class={SAFE[p.safety][1]}><Icon n="shield" size={18} />{SAFE[p.safety][0]}</li>
      <li class={tone}><Icon n="move" size={18} />{ease}</li>
    </ul>
  )
}
export function Pick({ trip, edit }: P) {
  const [all, setAll] = useState(false)
  const [voter, setVoter] = useState<string | null>(null)
  const n = countAges(trip.members)
  const list = query<Candidate[]>(trip, 'places.compare')
  const max = Math.max(1, ...list.map((c) => c.range?.[1] ?? 0))
  const set = (k: Age) => (v: number) => act('trip.setBasics', { [k]: v })
  const short = trip.shortlist
  const shown = all ? list : list.slice(0, 5)
  const chosen = trip.stops[0]?.place
  const voted = Object.keys(trip.votes).length
  return <>
    <Card title="誰去" icon="needs"><fieldset disabled={!edit} class="three">
      {(['adult', 'elder', 'kid'] as Age[]).map((k) => <Stepper key={k} icon={k} label={AGE_NAME[k]} value={n[k]} min={k !== 'kid' && n.adult + n.elder === 1 && n[k] === 1 ? 1 : 0} max={20} onChange={set(k)} />)}
    </fieldset></Card>
    <Card title={`${trip.days} 天`} icon="daily"><input type="range" min={1} max={21} value={trip.days} disabled={!edit} aria-label="幾天" onChange={(e) => act('trip.setBasics', { days: +e.currentTarget.value })} /></Card>
    <Card title="最想要，可以選三個" icon="sights"><div class="three pics">
      {(Object.keys(WISH_WORD) as Wish[]).map((w) => { const on = trip.wishes.includes(w); return <button key={w} disabled={!edit} aria-pressed={on} onClick={() => (!on && trip.wishes.length === 3 ? toast('最多選三個，先拿掉一個') : act('trip.setBasics', { wishes: on ? trip.wishes.filter((x) => x !== w) : [...trip.wishes, w] }))}><WishArt kind={w} /><span>{WISH_WORD[w]}</span></button> })}
    </div></Card>
    <Card title="比一比" icon="pick" cls="bare">
      <p class="hint">長條越短越確定，<Icon n="vote" size={16} /> 留下三個</p>
      {shown.map(({ place: p, range: r, good, warn }) => {
        const on = short.includes(p.id)
        return (
          <article key={p.id} class={`place ${on ? 'on' : ''}`}>
            <Scene kind={p.scene} seed={p.id} />
            <h3>{p.name}{chosen === p.id && <em>就去這裡</em>}</h3>
            <button class="heart" disabled={!edit} aria-pressed={on} aria-label={`${on ? '拿掉' : '留下'}${p.name}`} onClick={() => (!on && short.length === 3 ? toast('最多留三個，先拿掉一個') : act('place.shortlist', { places: on ? short.filter((x) => x !== p.id) : [...short, p.id] }))}><Icon n="vote" /></button>
            <div class="in">
              {r ? <><p class="cost"><b>{span(r)}</b> 元，{trip.members.length} 人全部</p><Bar r={r} max={max} mark={trip.cap} /></> : <p class="cost">資料不足，先不估</p>}
              <Facts p={p} />
              {festivalsAt([p.id]).length > 0 && <p class="fests"><Icon n="main" size={18} />{festivalsAt([p.id]).map((f) => `${festivalCard(f).month}${f.name}`).join('、')}</p>}
              <details><summary>為什麼</summary><p>{good.length > 0 && <span class="ok">{good.join('、')}。</span>}{warn.length > 0 && <span class="bad">{warn.join('、')}。</span>}</p><p>{[p.entryNote, p.easeNote, `警示：${p.safetyNote}`, p.season].filter(Boolean).join('。')}。</p></details>
            </div>
          </article>
        )
      })}
      {!all && <button class="wide" onClick={() => setAll(true)}>看全部 {list.length} 個地方</button>}
      <p class="fine">2027-01-01 的草稿，都未確認。金額是估計，出發前要重查。</p>
    </Card>
    {short.length > 0 && <Card title="大家投票" icon="vote">
      <div class="people">{trip.members.map((m) => <button key={m.id} aria-pressed={voter === m.id} class={trip.votes[m.id] ? 'done' : ''} onClick={() => setVoter(voter === m.id ? null : m.id)}><Icon n={m.age} size={28} /><span>{m.name}</span></button>)}</div>
      <p class="hint">{voter ? '現在選一個地方' : '先點一個人'}</p>
      <div class="three pics">{short.map((id) => { const v = Object.values(trip.votes).filter((x) => x === id).length; return <button key={id} disabled={!voter} onClick={() => { if (act('place.vote', { member: voter, place: id })) setVoter(null) }}><Scene kind={placeOf(id).scene} seed={id} /><span>{placeOf(id).name}</span><i class="votes">{v}</i></button> })}</div>
      {edit && <div class="choose">{short.map((id) => <button key={id} class={chosen === id ? '' : 'primary'} disabled={chosen === id} onClick={() => act('place.choose', { place: id, reason: voted ? '大家投票' : '' })}>{chosen === id ? <><Icon n="check" />{placeOf(id).name}</> : `就去${placeOf(id).name}`}</button>)}</div>}
    </Card>}
  </>
}

const NEEDS = ['走不久', '要午睡', '怕曬', '會暈車', '吃素', '會過敏', '要推車', '要固定吃藥']
export function Needs({ trip, edit }: P) {
  const [who, setWho] = useState(trip.members[0]!.id)
  const m = trip.members.find((x) => x.id === who) ?? trip.members[0]!
  return <>
    <Card title="每個人" icon="needs">
      <div class="people">{trip.members.map((x) => <button key={x.id} aria-pressed={x.id === m.id} class={x.needs.length ? 'done' : ''} onClick={() => setWho(x.id)}><Icon n={x.age} size={28} /><span>{x.name}</span></button>)}</div>
      <fieldset disabled={!edit}>
        <input key={m.id} class="name" aria-label="稱呼" maxLength={60} value={m.name} onChange={(e) => act('member.update', { member: m.id, name: e.currentTarget.value.trim() || m.name })} />
        <div class="chips">{NEEDS.map((n) => <button key={n} aria-pressed={m.needs.includes(n)} onClick={() => act('member.update', { member: m.id, needs: m.needs.includes(n) ? m.needs.filter((x) => x !== n) : [...m.needs, n] })}>{n}</button>)}</div>
      </fieldset>
      <p class="fine">只存在這支手機。用稱呼就好，不要填證件號碼。</p>
    </Card>
    <Card title="這趟有" icon="route"><div class="groups">{templateOf(trip.template).groups.map((g) => { const on = trip.groups.includes(g.id); return <button key={g.id} disabled={!edit} aria-pressed={on} onClick={() => act('groups.set', { groups: on ? trip.groups.filter((x) => x !== g.id) : [...trip.groups, g.id] })}><Icon n={g.id} size={30} /><span>{g.name}</span></button> })}</div></Card>
  </>
}

const TONES = ['var(--sea)', 'var(--coral)', 'var(--violet)', 'var(--leaf)', 'var(--blue)', 'var(--sun)']
export function Route({ trip, edit }: P) {
  const save = (stops: { id?: string; place: string; name: string; nights: number }[]) => act('stops.set', { stops })
  const fests = festivalsAt(trip.stops.map((s) => s.place))
  return <>
    <Card title="出發日" icon="daily"><input type="date" disabled={!edit} aria-label="出發日" value={trip.start} onChange={(e) => act('trip.setStart', { start: e.currentTarget.value })} />
      {edit && fests.length > 0 && <><p class="hint">{placeOf(trip.stops[0]!.place).name}的節慶，點了就排在那時候</p><div class="chips">{fests.map((f) => <button key={f.id} aria-pressed={festivalOf(trip)?.id === f.id} onClick={() => act('trip.setStart', { start: f.from })}>{f.name}<small>{festivalCard(f).dates}</small></button>)}</div></>}</Card>
    {trip.stops.length > 0 && <Card title={`${trip.days} 天，住 ${trip.stops.length} 個地方`} icon="stay">
      <div class="nights">{trip.stops.map((s, i) => <i key={s.id} style={{ flex: Math.max(s.nights, 0.4), background: TONES[i % 6] }}>{s.nights}</i>)}</div>
      {trip.stops.map((s, i) => (
        <fieldset key={s.id} class="stop" disabled={!edit} style={{ '--c': TONES[i % 6] }}>
          <input aria-label="住哪裡" maxLength={60} value={s.name} onChange={(e) => save(trip.stops.map((x) => (x === s ? { ...x, name: e.currentTarget.value.trim() || s.name } : x)))} />
          <button aria-label={`${s.name}少一晚`} disabled={!edit || !s.nights} onClick={() => save(trip.stops.map((x) => (x === s ? { ...x, nights: x.nights - 1 } : x)))}><Icon n="minus" /></button><b>{s.nights} 晚</b>
          <button aria-label={`${s.name}多一晚`} onClick={() => save(trip.stops.map((x) => (x === s ? { ...x, nights: x.nights + 1 } : x)))}><Icon n="plus" /></button>
          {trip.stops.length > 1 && <button aria-label={`拿掉${s.name}`} onClick={() => save(trip.stops.filter((x) => x !== s))}><Icon n="close" /></button>}
        </fieldset>
      ))}
      {edit && <label class="wide select"><Icon n="plus" />再加一站<select value="" onChange={(e) => { const p = placeOf(e.currentTarget.value); e.currentTarget.value = ''; save([...trip.stops, { place: p.id, name: p.name, nights: 1 }]) }}><option value="" disabled>選地方</option>{PLACES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    </Card>}
    <Money trip={trip} edit={edit} cap />
  </>
}

const VERDICT = { ok: ['夠用', 'ok'], tight: ['可能超過', 'mid'], over: ['最低也超過', 'bad'] } as const
export function Money({ trip, edit = false, cap = false }: { trip: Trip; edit?: boolean; cap?: boolean }) {
  const b = query<ReturnType<typeof budget>>(trip, 'trip.budget')
  if (!b.range[1]) return <Card title="花多少" icon="coin"><p class="hint">選好地方就會估</p></Card>
  const max = Math.max(b.cap ?? 0, ...b.history.map((h) => h.range[1]), b.range[1])
  const names = Object.fromEntries(templateOf(trip.template).stations.map((s) => [s.id, s.name]))
  return (
    <Card title="花多少" icon="coin">
      <p class="cost big"><b>{span(b.range)}</b> 元{b.verdict && <em class={VERDICT[b.verdict][1]}>{VERDICT[b.verdict][0]}</em>}</p>
      <div class="funnel">{b.history.slice(-4).map((h, i, a) => <div key={h.at + i}><span>{names[h.station]}</span><Bar r={h.range} max={max} mark={b.cap} color={i === a.length - 1 ? 'var(--sea)' : 'var(--line2)'} /></div>)}</div>
      {cap && <label class="field"><span>上限，可不填</span><input type="number" inputMode="numeric" min={0} step={1000} disabled={!edit} value={trip.cap ?? ''} onChange={(e) => act('cap.set', { cap: e.currentTarget.value === '' ? null : +e.currentTarget.value })} /></label>}
      {b.planned > 0 && <p class="hint">行程排出 {wan(b.planned)} 元</p>}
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
    <Card title="最大的兩筆" icon="book"><CostForm trip={trip} edit={edit} k="move" /><CostForm trip={trip} edit={edit} k="stay" /></Card>
    <Money trip={trip} />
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
      <AddLine label={type === 'food' ? '加餐廳' : '加景點'} placeholder="名稱" onAdd={(name) => act('spot.add', { name, type, kind: trip.spots.filter((s) => s.kind === 'must').length < 4 ? 'must' : 'maybe' })} /></>}
  </Card>
}

const KIND: Record<DayKind, string> = { move: '移動', main: '重點', easy: '輕鬆', rest: '休息' }
export function Daily({ trip, edit }: P) {
  const [at, setAt] = useState(0)
  const day = trip.plan[Math.min(at, trip.plan.length - 1)]
  const i = day ? trip.plan.indexOf(day) : 0
  const date = (n: number) => { if (!trip.start) return ''; const d = new Date(`${trip.start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}` }
  return <>
    {trip.plan.length < trip.days && edit && <button class="primary wide" disabled={!trip.stops.length} onClick={() => act('plan.scaffold')}><Icon n="daily" />先幫我排{trip.plan.length ? `剩下 ${trip.days - trip.plan.length} 天` : '一版'}</button>}
    {trip.plan.length > trip.days && <p class="warn"><Icon n="alert" />多了 {trip.plan.length - trip.days} 天，拿掉或改天數</p>}
    {day && <>
      <div class="days" role="tablist">{trip.plan.map((d, n) => <button key={d.id} role="tab" aria-selected={n === i} class={d.kind} onClick={() => setAt(n)}><small>{date(n) || `第`}</small><b>{n + 1}</b><Icon n={d.kind} size={18} /></button>)}</div>
      <DayView key={day.id} trip={trip} day={day} n={i} edit={edit} go={setAt} />
    </>}
  </>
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
    <ol class="line">{day.items.map((i) => <ItemView key={i.id} item={i} edit={edit} where={trip.stops[0]?.name ?? ''} />)}</ol>
    {edit && left.length > 0 && <><p class="hint">還沒排進去，點一下排在 {time}</p><div class="chips left">{left.slice(0, 12).map((x) => <button key={x.name} class={x.must ? 'must' : ''} onClick={() => act('item.add', { day: day.id, time, title: x.name })}>{x.must && <Icon n="heart" size={18} />}{x.name}</button>)}</div></>}
    {edit && <><div class="addtime"><input type="time" aria-label="幾點" value={time} onInput={(e) => setTime(e.currentTarget.value)} /><AddLine label="加一件事" placeholder="做什麼" onAdd={(title) => act('item.add', { day: day.id, time, title })} /></div>
      <div class="tools"><button disabled={n === 0} onClick={() => { if (act('day.swap', { a: day.id, b: trip.plan[n - 1]!.id })) go(n - 1) }}><Icon n="back" />往前</button><button disabled={n === trip.plan.length - 1} onClick={() => { if (act('day.swap', { a: day.id, b: trip.plan[n + 1]!.id })) go(n + 1) }}>往後<Icon n="next" /></button><button onClick={() => act('day.remove', { id: day.id })}><Icon n="trash" />拿掉這天</button></div></>}
  </Card>
}
function ItemView({ item: i, edit, where }: { item: Item; edit: boolean; where: string }) {
  const money = Object.values(i.cost).reduce((a, b) => a + (b ?? 0), 0)
  const icon = guess(i.title)
  return <li class={icon}>
    <span class="dot"><Icon n={icon} size={20} /></span>
    <details><summary><time>{i.time}</time><b>{i.title}</b>{i.fixed && <em class="ok">已訂</em>}</summary>
      {i.why && <p>{i.why}</p>}
      {(i.prep.length > 0 || i.onDay.length > 0) && <ul>{i.prep.map((p) => <li key={p}><Icon n="ready" size={16} />{p}</li>)}{i.onDay.map((p) => <li key={p}><Icon n="bell" size={16} />{p}</li>)}</ul>}
      {money > 0 && <p class="hint">{wan(money)} 元</p>}
      {i.backup && <p class="backup"><Icon n="umbrella" size={18} />{i.backup}</p>}
      <div class="tools"><a href={mapsLink(`${i.title} ${where}`)} target="_blank" rel="noreferrer"><Icon n="map" />地圖</a>
        {edit && <><button onClick={() => act('item.update', { id: i.id, fixed: !i.fixed })}><Icon n="book" />{i.fixed ? '解除已訂' : '已訂'}</button>{i.backup && !i.fixed && <button onClick={() => act('item.useBackup', { id: i.id })}><Icon n="swap" />換備案</button>}<button aria-label={`拿掉${i.title}`} onClick={() => act('item.remove', { id: i.id })}><Icon n="trash" /></button></>}</div>
    </details>
  </li>
}

/** 漏了就走不成的事集中在這裡；每天的準備收起來，只當提醒。 */
export function Ready({ trip }: P) {
  const prep = prepChecks(trip)
  const days = trip.plan.map((d, n) => ({ d, n, list: prep.filter((p) => p.day === n) })).filter((x) => x.list.length)
  const must = OPEN_STATIONS.flatMap((s) => checksFor(trip, s).filter((c) => c.must))
  const left = prep.filter((c) => !trip.checks[c.id]).length
  return <>
    {must.length > 0 && <Card title="漏了就走不成" icon="alert"><Checks trip={trip} list={must} /></Card>}
    {days.length > 0 && <Fold title={`每天的準備，還有 ${left} 件`} icon="daily">{days.map(({ d, n, list }) => <details key={d.id} class="prep"><summary><b class={`num ${d.kind}`}>{n + 1}</b>{d.title}<span class="mid">{list.filter((c) => !trip.checks[c.id]).length || <Icon n="check" size={18} />}</span></summary><Checks trip={trip} list={list} /></details>)}</Fold>}
  </>
}
/** 只把漏了就走不成的事攤開，其他收成提醒，不勾也能過。 */
export function Gate({ trip, station }: { trip: Trip; station: StationId }) {
  const all = checksFor(trip, station)
  const must = trip.template === 1 ? all : all.filter((c) => c.must), rest = all.filter((c) => !must.includes(c))
  return <>
    {must.length > 0 && station !== 'ready' && <Card title="一定要確認" icon="alert"><Checks trip={trip} list={must} /></Card>}
    {rest.length > 0 && <Fold title={`提醒 ${rest.length} 件，可以不勾`} icon="hint"><Checks trip={trip} list={rest} /></Fold>}
  </>
}
