import { useEffect, useRef, useState } from 'preact/hooks'
import { habitText, suggest } from '../core/habits'
import { placeOf } from '../core/places'
import type { Shared } from '../core/share'
import type { Trip } from '../core/types'
import { Icon, Scene } from './art'
import { DayTiles } from './family'
import { shares, type Shares } from './cloud'
import { copy, dropHabit, isLinked, keepHabit, openShared, query, setLink, shareLink, toast, toggleHabit, useStore } from './store'
import { Card, Fold, span } from './ui'

/** 別人打開看到的樣子。 */
export function SharedPage({ x }: { x: Shared }) {
  const people = x.party.adult + x.party.elder + x.party.kid
  return <>
    <header class="hero tall"><Scene kind={placeOf(x.stops[0]?.place ?? 'taiwan').scene} seed="shared" /><div><h1>{x.name}</h1><p>{x.stops.map((s) => s.name).join(' → ')}，{x.plan.length} 天，{people} 人{x.cost && `，約 ${span(x.cost)} 元`}</p></div></header>
    <DayTiles plan={x.plan} />
    {x.why.length > 0 && <Fold title="為什麼這樣排" icon="log">{x.why.map((d, i) => <div class="why" key={i}><b>{d.choice}</b>{d.reason && <span>{d.reason}</span>}{d.rejected && <small>沒選：{d.rejected}</small>}</div>)}</Fold>}
    <div class="bottom"><button class="primary" onClick={() => copy(x)}><Icon n="plus" />複製成我的行程</button><button onClick={() => openShared(null)}>關掉</button></div>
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
