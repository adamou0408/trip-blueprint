import { useEffect, useRef, useState } from 'preact/hooks'
import { festivalCard, festivalInfo, type Festival } from '../core/festivals'
import { glance, PACE, sceneFor } from '../core/glance'
import { habitText, suggest } from '../core/habits'
import { placeOf } from '../core/places'
import type { Shared } from '../core/share'
import type { Member, Trip } from '../core/types'
import { Icon, Scene } from './art'
import { DayTiles } from './family'
import { shares, type Shares } from './cloud'
import { copy, dropHabit, isLinked, keepHabit, openFestival, openShared, query, setLink, shareLink, startFestival, toast, toggleHabit, useStore } from './store'
import { Split } from './money'
import { Card, Fold, guess, span } from './ui'

/** 國內或國外、在哪裡，一定貼在圖上。 */
export const Where = ({ abroad, where }: { abroad: boolean; where: string }) => <span class={`where ${abroad ? 'far' : ''}`}><Icon n={abroad ? 'plane' : 'pick'} size={16} />{abroad ? '國外' : '國內'}<b>{where}</b></span>
/** 別人分享的行程：首頁的範例、真的分享都用這張卡。 */
export function TripCard({ x, example, onClick }: { x: Omit<Shared, 'cost' | 'why' | 'wishes' | 'from' | 'v'>; example: boolean; onClick: () => void }) {
  const g = glance(x)
  return <button class="ref" onClick={onClick}><Scene kind={placeOf((x.stops[Math.floor((x.stops.length - 1) / 2)] ?? { place: 'taiwan' }).place).scene} seed={x.id} /><Where abroad={g.abroad} where={g.where.join('・')} />{example && <em>範例</em>}
    <b>{x.name}</b><span class="stars">{g.best.map((b) => <span key={b.name}><Icon n="main" size={16} />{b.name}</span>)}</span><small>{x.plan.length} 天，{g.fit.map((f) => f.text).join('、')}，{PACE[g.pace]}</small></button>
}
/** 別人打開看到的樣子：先看吸不吸引我，想細看再往下滑。 */
export function SharedPage({ x }: { x: Shared }) {
  const people = x.party.adult + x.party.elder + x.party.kid, g = glance(x)
  return <>
    <header class="hero tall"><Scene kind={placeOf((x.stops[Math.floor((x.stops.length - 1) / 2)] ?? { place: 'taiwan' }).place).scene} seed="shared" /><Where abroad={g.abroad} where={g.where.join('・')} /><div><h1>{x.name}</h1><p>{x.example ? '虛構的範例，給你參考做法' : x.stops.map((s) => s.name).join(' → ')}</p></div></header>
    {g.best.length > 0 && <div class="best">{g.best.map((b) => <figure key={b.name}><Scene kind={sceneFor(b.name, b.place)} seed={`b${b.name}`} /><Icon n={guess(b.name) === 'main' ? 'main' : guess(b.name)} size={34} /><figcaption>{b.name}{b.day && <small>第 {b.day} 天</small>}</figcaption></figure>)}</div>}
    <ul class="glance">
      <li><Icon n="daily" size={26} /><b>{x.plan.length} 天</b><small>{people} 人</small></li>
      <li><Icon n={g.fit[0]!.icon} size={26} /><b>{g.fit[0]!.text}</b><small>{g.fit.slice(1).map((f) => f.text).join('、')}</small></li>
      <li><Icon n="coin" size={26} /><b>{x.cost && people ? `${span([x.cost[0] / people, x.cost[1] / people])}` : '沒有寫'}</b><small>{x.cost ? '元，每人約' : '花費'}</small></li>
      <li><span class="pace" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} class={n <= g.pace ? 'on' : ''} />)}</span><b>{PACE[g.pace]}</b><small>{g.paceWhy}</small></li>
    </ul>
    <h2>每天做什麼</h2>
    <DayTiles plan={x.plan} />
    {x.why.length > 0 && <Fold title="為什麼這樣排" icon="log">{x.why.map((d, i) => <div class="why" key={i}><b>{d.choice}</b>{d.reason && <span>{d.reason}</span>}{d.rejected && <small>沒選：{d.rejected}</small>}</div>)}</Fold>}
    <div class="bottom"><button class="primary" onClick={() => copy(x)}><Icon n="plus" />用這個當我的行程</button><button onClick={() => openShared(null)}>只是看看</button></div>
  </>
}
const PARTY = (kids: boolean): Member[] => [...Array(kids ? 3 : 2)].map((_, i) => ({ id: String(i), name: '', age: i === 2 ? 'kid' as const : 'adult' as const, needs: [] }))
/** 節慶先看再決定：花多少、怎麼去、要注意什麼。地點和日期是綁在一起的。 */
export function FestivalPage({ f }: { f: Festival }) {
  const [kids, setKids] = useState(false)
  const c = festivalCard(f), p = placeOf(f.place), i = festivalInfo(f, PARTY(kids))
  return <>
    <header class="hero tall"><Scene kind={p.scene} seed="fest" look={f.look} /><Where abroad={c.abroad} where={c.where} /><div><h1>{f.name}</h1><p>{f.see}</p></div></header>
    {i.watch.length > 0 && <ul class="flags big">{i.watch.map((w) => <li key={w}><Icon n="alert" size={18} />{w}</li>)}</ul>}
    <ul class="glance">
      <li><Icon n="daily" size={26} /><b>{c.dates}</b><small>{f.when ?? (f.fixed ? '日期已公布' : '日期是估計')}</small></li>
      <li><Icon n="clock" size={26} /><b>{f.days} 天</b><small>建議，可以改</small></li>
      <li><Icon n="plane" size={26} /><b>{p.hours ? `飛 ${p.hours[0] === p.hours[1] ? p.hours[0] : p.hours.join('–')} 小時` : '不用出國'}</b><small>{p.entryNote}</small></li>
      <li><Icon n="move" size={26} /><b>{['', '要開車', '要安排', '好移動'][p.ease]}</b><small>{p.easeNote}</small></li>
    </ul>
    <Card title="大概花多少" icon="coin">
      <div class="seg" role="group" aria-label="誰去"><button aria-pressed={!kids} onClick={() => setKids(false)}>兩個大人</button><button aria-pressed={kids} onClick={() => setKids(true)}>兩大一小</button></div>
      {i.range && i.parts ? <><p class="cost big"><b>{span(i.range)}</b> 元，{f.days} 天全部</p><Split parts={i.parts} /><p class="hint">平常日子的估計，節慶時住宿會更貴。</p></> : <p class="hint">資料不足，先不估</p>}
      {i.price && <p class="note"><Icon n="stay" size={20} />{i.price}</p>}
      <p class="note save"><Icon n="coin" size={20} />省錢：{f.cheap}</p>
    </Card>
    {i.more.length > 0 && <><h2>{p.name}還有</h2><div class="fest">{i.more.map((x) => <button key={x.id} onClick={() => { openFestival(x); scrollTo(0, 0) }}><Scene kind={p.scene} seed={`x${x.id}`} look={x.look} /><b>{x.name}</b><small>{festivalCard(x).dates}</small></button>)}</div></>}
    <p class="fine"><a href={f.src} target="_blank" rel="noreferrer noopener">日期來源</a>，查於 2027-01-01，出發前再查一次。</p>
    <div class="bottom"><button class="primary" onClick={() => void startFestival(f)}><Icon n="plus" />用這個開始規劃</button><button onClick={() => openFestival(null)}>只是看看</button></div>
  </>
}
export function Share({ trip }: { trip: Trip }) {
  const [cost, setCost] = useState(true)
  const { habits, link } = useStore()
  const real = isLinked(trip)
  const [n, setN] = useState<Shares | null>(null)
  useEffect(() => { if (real) shares(trip.id).then(setN, () => {}) }, [trip.id, link])
  const learn = trip.example ? [] : suggest(trip, habits)
  if (!trip.plan.length) return <Card title="還不能分享" icon="review"><p class="hint">排好每天行程，就能分享給別人。</p></Card>
  return <>
    <Card title="分享給別人" icon="review">
      <ul class="safe"><li><Icon n="shield" />名字、電話、訂位代號會先拿掉</li><li><Icon n="eye" />看得到每天去哪、為什麼這樣排</li></ul>
      <button class="switch" role="switch" aria-checked={cost} onClick={() => setCost(!cost)}><Icon n="coin" />花多少也給別人看<i /></button>
      <button class="primary wide big" onClick={() => openShared(query<Shared>(trip, 'share.preview', { cost }))}><Icon n="eye" size={28} />看別人會看到什麼</button>
      <button class="wide" onClick={() => (real ? void shareLink(trip, cost) : toast('這趟只存在這支手機，存到雲端的旅行才有連結'))}><Icon n="link" />傳連結給別人</button>
      {!!n?.links && <div class="due"><span>{n.copies ? <><b>{n.copies}</b> 個人拿去用了</> : '連結已經傳出去'}<small>之後改行程，連結裡不會跟著變</small></span><button class="text" onClick={() => shares(trip.id, true).then((x) => { setN(x); toast('分享的連結都打不開了') }, () => toast('現在連不上，還沒收回'))}>全部收回</button></div>}
    </Card>
    {learn.length > 0 && <Card title="下次要幫你帶入嗎？" icon="heart">{learn.map((h) => <div class="due" key={h.id}><span>{habitText(h)}</span><button class="text" onClick={() => keepHabit(h)}>記住</button></div>)}<p class="fine">只存在這支手機，首頁可以關掉或刪除。</p></Card>}
  </>
}
/** 首頁上記得的習慣：看得到、關得掉、刪得掉。 */
export function Habits() {
  const { habits } = useStore()
  if (!habits.length) return null
  return <Fold title={`記得的習慣（${habits.length}）`} icon="heart">{habits.map((h) => <div class="due" key={h.id}><button class="switch" role="switch" aria-checked={h.on} onClick={() => toggleHabit(h.id)}>{habitText(h)}<i /></button><button aria-label={`忘記：${habitText(h)}`} onClick={() => dropHabit(h.id)}><Icon n="trash" /></button></div>)}<p class="fine">開新旅行時自動帶入，都能再改。</p></Fold>
}
/** 把連結交給人：手機有分享選單就用，沒有就複製。 */
export function SendLink({ url, text }: { url: string; text: string }) {
  const ref = useRef<HTMLDialogElement>(null), box = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const grab = async () => {
    // 區網的 http 網址沒有 clipboard，用舊方法
    try { await navigator.clipboard.writeText(url) } catch { box.current?.select(); if (!document.execCommand('copy')) return toast('長按上面的連結來複製') }
    toast('複製好了，貼給對方'); ref.current?.close()
  }
  return <dialog ref={ref} onClose={() => setLink(null)}><header><h2><Icon n="link" />連結好了</h2><button aria-label="關閉" onClick={() => ref.current?.close()}><Icon n="close" /></button></header>
    <p>{text}</p><input ref={box} class="url" readOnly aria-label="連結" value={url} onFocus={(e) => e.currentTarget.select()} />
    {'share' in navigator ? <button class="primary wide big" onClick={() => void navigator.share({ text, url }).then(() => ref.current?.close(), () => {})}><Icon n="trip" size={28} />傳給對方</button> : null}
    <button class={'share' in navigator ? 'wide' : 'primary wide big'} onClick={() => void grab()}><Icon n="link" />複製連結</button>
  </dialog>
}
