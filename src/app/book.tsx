import { useState } from 'preact/hooks'
import { chosenOf, fresh, handled, isGround, linksOf, offerBoard, orphans, readReceipt, slotsOf, wayOffer, type Slot } from '../core/book'
import { fillDrafts } from '../core/helper'
import type { Draft, Offer, Trip } from '../core/types'
import { ON_SPOT } from '../core/ride'
import { Icon } from './art'
import { BestOne } from './best'
import { DriveAsk, rideIcon } from './rides'
import { useDraft } from './draft'
import { act, brainOf, fillAi, isReal, toast, useStore } from './store'
import { AddLine, wan } from './ui'

const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
const when = (s: Slot) => (s.from ? `${md(s.from)}${s.to === s.from ? '' : ` 到 ${md(s.to)}`}` : '日期還沒定')
const refund = (o: Pick<Offer, 'refund' | 'until'>) => (o.refund === 'free' ? `${o.until ? `${md(o.until)} 前` : ''}免費取消` : o.refund === 'no' ? '不能退' : '能不能退還沒查')
type Row = Pick<Offer, 'title' | 'price' | 'mins' | 'refund' | 'until' | 'note' | 'url' | 'ride' | 'best' | 'why' | 'no' | 'sim' | 'checkedAt'> & { key: string; old: boolean; choose: () => void; drop?: () => void }

/** 交通住宿一段一段來：只打開現在要處理的那一段，其他收成一行。 */
export function Slots({ trip, edit }: { trip: Trip; edit: boolean }) {
  const slots = slotsOf(trip), lost = orphans(trip), [open, setOpen] = useState<string | null>(null)
  const pending = (s: Slot) => { const o = chosenOf(trip, s.id); return !o || !fresh(o, s) }
  const now = open ?? (slots.find(pending) ?? slots.find((s) => !handled(chosenOf(trip, s.id))))?.id
  const ready = slots.filter((s) => handled(chosenOf(trip, s.id))).length
  return <section class="card slots" aria-label="交通和住宿"><h2 class="row"><span><Icon n="book" />一段一段訂</span><small>訂好 {ready}/{slots.length}</small></h2>
    {!trip.start && <p class="hint">先選出發日，才查得到班次和空房</p>}
    {lost.map((o) => <div class="lostone" key={o.id}><p class="warn"><Icon n="alert" size={18} />行程改過，「{o.title}」訂的是 {md(o.from)}，記得去改或取消</p>{edit && <button class="text" onClick={() => act('offer.drop', { id: o.id })}>處理好了，拿掉</button>}</div>)}
    {slots.map((s) => { const o = chosenOf(trip, s.id), on = s.id === now, ok = o && fresh(o, s); return <article key={s.id} class={`${on ? 'on' : ''} ${o && ok ? o.state : ''}`}>
      <button class="head" aria-expanded={on} onClick={() => setOpen(on ? '' : s.id)}><Icon n={s.kind === 'stay' ? 'stay' : s.fly ? 'plane' : 'move'} size={24} /><span><b>{s.name}</b><small>{when(s)}{ok && o && `，${o.title}`}</small></span><em>{!o ? '還沒選' : !ok ? '日期改了' : o.state === 'booked' ? <><Icon n="check" size={16} />訂好了</> : handled(o) ? '不用訂' : '選好了'}</em></button>
      {on && <One key={`${s.id}${o?.id}`} trip={trip} s={s} edit={edit} next={() => setOpen(null)} />}
    </article> })}
  </section>
}
function One({ trip, s, edit, next }: { trip: Trip; s: Slot; edit: boolean; next: () => void }) {
  const got = chosenOf(trip, s.id), d = trip.drafts.find((x) => x.field === `offer:${s.id}`), [more, setMore] = useState(false)
  const links = linksOf(trip, s), ok = got && fresh(got, s)
  const mine: Row[] = trip.offers.filter((o) => o.slot === s.id && o !== got).map((o) => ({ ...o, key: o.id, old: !fresh(o, s), choose: () => { if (act('offer.pick', { id: o.id })) setMore(false) }, drop: () => act('offer.drop', { id: o.id }) }))
  const rows = [...fromDraft(d, next), ...mine], live = rows.filter((r) => !r.old)
  if (got && ok && !more) return <Chosen trip={trip} s={s} o={got} edit={edit} news={!!d?.options.length && got.price === null} others={got.state === 'picked' && (rows.length > 0 || edit) ? () => setMore(true) : undefined} done={next} />
  const ground = isGround(s), board = offerBoard(trip, s, rows.map((r) => ({ ...r, id: r.key })))
  const take = (id: string) => { const r = rows.find((x) => x.key === id); if (r) r.choose(); else if (act('offer.add', wayOffer(s, id, board))) setMore(false) }
  const brain = brainOf(trip), real = isReal(brain), can = edit && !rows.length && (real ? !!trip.start : fillDrafts(trip).some((x) => x.field === `offer:${s.id}`))
  return <div class="body">
    {(s.a === '目的地' || s.b === '目的地') && <p class="hint">先到「去哪裡」寫哪個城市，才查得準</p>}
    {live.some((r) => r.sim) && <p class="demo">示範的選項，不是真的查到的</p>}
    {!rows.length && d && !d.options.length && <p class="hint">AI 查過，查不到：{d.why}</p>}
    {ground && edit && <DriveAsk trip={trip} />}
    {(ground || rows.length > 0) && <BestOne title={s.name} board={board} icon={(id) => (ground ? rideIcon(rows.find((r) => r.key === id)?.ride ?? id) : s.kind === 'stay' ? 'stay' : 'plane')} accept={edit ? () => take(board.pick) : undefined} choose={edit ? (o) => { if (rows.find((r) => r.key === o.id)?.old) toast('日期改過，要重查'); else take(o.id) } : undefined}
      extra={(o) => { const drop = rows.find((r) => r.key === o.id)?.drop; return edit && drop && <button class="text" aria-label={`拿掉${o.name}`} onClick={drop}><Icon n="trash" size={18} /></button> }} />}
    {can && <button class="primary wide" disabled={!!brain?.running} onClick={() => void fillAi(trip, `offer:${s.id}`)}><Icon n="chat" />{brain?.running ? 'Claude 正在查' : real ? 'Claude 上網找選項' : 'AI 幫我找選項'}</button>}
    <p class="hint outs">自己找：{links.map((l) => <a key={l.name} href={l.url} target="_blank" rel="noreferrer">{l.name}<Icon n="link" size={16} /></a>)}</p>
    {edit && <AddLine label={`我找到的${s.kind === 'stay' ? '住宿' : '班次'}`} draft={`offer-${s.id}`} placeholder={s.kind === 'stay' ? '住宿名字，例如海邊民宿' : '例如：早上的直飛'} onAdd={(title) => { const r = act('offer.add', { slot: s.id, title }); return r }} />}
    {more && <button class="text" onClick={() => setMore(false)}>不換了</button>}
  </div>
}
/** AI 交的草稿直接放進這一段比；選了才算數。 */
function fromDraft(d: Draft | undefined, next: () => void): Row[] {
  return (d?.options ?? []).flatMap((o, n) => { const i = o.calls.find((c) => c.name === 'offer.add')?.input as Partial<Offer> | undefined; return i ? [{ key: `${d!.id}-${n}`, title: i.title ?? o.label, price: i.price ?? null, mins: i.mins ?? null, refund: i.refund ?? '', until: i.until ?? '', note: i.note ?? '', url: i.url || (o.sources[0]?.url ?? ''), ride: i.ride, best: i.best, why: i.why, no: i.no, checkedAt: o.sources[0]?.checkedAt ?? d!.at.slice(0, 10), ...(d!.sim ? { sim: true as const } : {}), old: false, choose: () => { if (act('draft.accept', { picks: [{ id: d!.id, options: [n] }] })) next() } }] : [] })
}
function Chosen({ trip, s, o, edit, news, others, done }: { trip: Trip; s: Slot; o: Offer; edit: boolean; news?: boolean; others?: (() => void) | undefined; done: () => void }) {
  const [back, setBack] = useState(false), links = linksOf(trip, s, o.ride), onspot = o.state === 'picked' && ON_SPOT.includes(o.ride ?? ''), to = o.url && !o.sim ? [{ name: '這個選項的網頁', url: o.url }, ...links] : links
  return <div class="body">
    <div class="offer"><p class="top1"><b>{o.title}</b><strong>{o.price === null ? '票價還沒查' : `${wan(o.price)} 元`}</strong></p>{!onspot && <p class="marks"><i class={o.refund === 'free' ? 'plus' : o.refund === 'no' ? 'minus' : ''}><Icon n={o.refund === 'free' ? 'check' : o.refund === 'no' ? 'close' : 'alert'} size={16} />{refund(o)}</i>{o.sim && <i>示範，不算進花費</i>}</p>}{onspot && <p class="hint">到時候再搭就好，不用先訂</p>}{o.note && <p class="hint">{o.note}</p>}</div>
    {news && others && <button class="primary wide" onClick={others}><Icon n="check" />AI 查到價格了，看一下</button>}
    {onspot ? others && <p class="hint outs"><button class="text" onClick={others}>換一個</button></p> : o.state === 'booked' ? edit && <button class="text" onClick={() => act('offer.drop', { id: o.id })}>取消了，拿掉</button>
      : back ? <Receipt s={s} o={o} done={done} cancel={() => setBack(false)} />
      : <>{to.slice(0, 1).map((l) => <a key={l.name} class="button primary wide" href={l.url} target="_blank" rel="noreferrer">去訂：{l.name}<Icon n="link" size={18} /></a>)}
        {links[0]?.note && <p class="hint">日期幫你帶過去。{links[0].note}</p>}
        {edit && <button class="wide" onClick={() => setBack(true)}><Icon n="check" />訂好了，記下來</button>}
        <p class="hint outs">{to.slice(1).map((l) => <a key={l.name} href={l.url} target="_blank" rel="noreferrer">{l.name}<Icon n="link" size={16} /></a>)}{others && <button class="text" onClick={others}>換一個</button>}</p></>}
  </div>
}
/** 貼上確認信，讀出金額和取消期限，人看過再存。原文和訂位代號不存。 */
function Receipt({ s, o, done, cancel }: { s: Slot; o: Offer; done: () => void; cancel: () => void }) {
  const [price, setPrice] = useDraft(`${useStore().current}/paid-${o.id}`)
  const [free, setFree] = useState<Offer['refund']>(o.sim ? '' : o.refund), [until, setUntil] = useState(o.sim ? '' : o.until), [read, setRead] = useState<ReturnType<typeof readReceipt> | null>(null)
  const paste = (text: string) => { if (!text.trim()) return setRead(null); const r = readReceipt(text, s); setRead(r); if (r.price !== null) setPrice(String(r.price)); if (r.refund) setFree(r.refund); if (r.until) setUntil(r.until) }
  return <div class="receipt">
    <label class="letter"><span>把確認信整段貼進來，金額和日期自動填</span><textarea rows={3} aria-label="貼上確認信" placeholder="長按貼上。不貼也可以，直接填下面" onInput={(e) => paste(e.currentTarget.value)} /></label>
    {read && <p class="hint" role="status">{read.price !== null ? `讀到 ${read.price.toLocaleString('en-US')} 元。` : read.other ? `讀到 ${read.other}，請換成台幣再填。` : '沒讀到金額，請自己填。'}信的原文和訂位代號不會存</p>}
    {read?.dates === false && <p class="warn"><Icon n="alert" size={18} />信裡的日期和這一段（{when(s)}）不一樣，看一下有沒有訂錯</p>}
    <label class="field"><span>全部人一共幾元</span><input type="number" inputMode="numeric" min={0} aria-label="訂了多少錢" value={price} onInput={(e) => setPrice(e.currentTarget.value)} /></label>
    <div class="seg" role="group" aria-label="能不能退">{([['free', '能免費取消'], ['no', '不能退'], ['', '不知道']] as const).map(([k, t]) => <button key={k} aria-pressed={free === k} onClick={() => setFree(k)}>{t}</button>)}</div>
    {free === 'free' && <label class="field"><span>最晚哪天取消，前面會提醒</span><input type="date" aria-label="免費取消到哪天" value={until} onInput={(e) => setUntil(e.currentTarget.value)} /></label>}
    <button class="primary wide" disabled={price === '' || +price < 0} onClick={() => { if (act('offer.book', { id: o.id, price: +price, refund: free, until: free === 'free' ? until : '' })) { setPrice(''); done() } }}><Icon n="check" />存起來</button>
    <button class="text" onClick={cancel}>還沒訂</button>
  </div>
}
