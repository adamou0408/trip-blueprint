import { useState } from 'preact/hooks'
import { draftMoved } from '../core/actions'
import { entryPlaces, HOME_PASSPORT } from '../core/entry'
import { canLook, fillDrafts, needsReal } from '../core/helper'
import { placeOf } from '../core/places'
import type { Board } from '../core/best'
import { isSortField } from '../core/sort'
import { specOf } from '../core/spec'
import type { Draft, EntryRule, Source, StationId, Trip } from '../core/types'
import { Icon } from './art'
import { act, brainOf, effect, fillAi, isReal, useStore } from './store'
import { rideIcon } from './rides'
import { AddLine } from './ui'

const icon = (field: string) => ({ where: 'pick', people: 'needs', when: 'daily', move: 'move', stay: 'stay', spots: 'sights', plan: 'daily', ride: 'metro' }[field] ?? 'pass')
/** 交通住宿和每一餐在自己的畫面選，這裡只說一聲。 */
const isMeal = (d: { field: string }) => d.field.startsWith('meal:')
const isOffer = (d: Draft) => d.field.startsWith('offer:') || isMeal(d)
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }
/** 來源：點得開、看得到是哪個網站、哪天查的。 */
const Sources = ({ list }: { list: Source[] }) => list.length ? <p class="srcs">{list.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer"><Icon n="link" size={16} /><span>{s.title}<small>{host(s.url)}，{md(s.checkedAt)} 查</small></span></a>)}</p> : null
const Rule = ({ r }: { r: EntryRule }) => <dl class="rule"><div><dt>簽證</dt><dd>{r.visa}</dd></div><div><dt>能待多久</dt><dd>{r.stay || '沒查到'}</dd></div><div><dt>護照效期</dt><dd>{r.passport || '沒查到，先問航空公司'}</dd></div>{r.todo && <div><dt>先辦好</dt><dd>{r.todo}</dd></div>}</dl>

/** main：有要請人看的、或 AI 可以先做的，這時它是畫面上最重要的事；side：只剩查不到的，說一聲就好。 */
export function useDesk(trip: Trip, edit: boolean): 'main' | 'side' | null {
  if (!edit || !trip.stops.length) return null
  return trip.drafts.some((d) => d.options.length && !isSortField(d.field) && !isMeal(d)) || fillDrafts(trip).some((d) => !isMeal(d)) || brainOf(trip)?.running || (isReal(brainOf(trip)) && canLook(trip).length) ? 'main' : trip.drafts.some((d) => !isMeal(d)) ? 'side' : null
}

/** 要你決定的：AI 先填好，人看過一次採用。 */
export function Desk({ trip, go, only }: { trip: Trip; go?: (s: StationId) => void; only?: StationId }) {
  const rows = specOf(trip), here = (id: string) => !only || rows.find((r) => r.id === id)?.station === only
  // 交通住宿在自己的畫面一段一段比，這裡只說一聲
  const trips = only ? 0 : trip.drafts.filter((d) => d.options.length && isOffer(d) && !isMeal(d)).length, meals = only ? 0 : trip.drafts.filter((d) => d.options.length && isMeal(d)).length
  // 丟進來整理好的，在許願清單裡看
  const sorts = only ? 0 : trip.drafts.filter((d) => isSortField(d.field)).reduce((n, d) => n + d.options.length, 0)
  const list = trip.drafts.filter((d) => d.options.length && !isOffer(d) && !isSortField(d.field) && !(only && d.field === 'ride') && here(d.field)), lost = trip.drafts.filter((d) => !d.options.length && !isSortField(d.field) && !(only && isOffer(d)) && here(d.field) && rows.find((r) => r.id === d.field)?.state === 'notfound')
  const [pick, setPick] = useState<Record<string, number[]>>({})
  const many = (d: Draft) => rows.find((r) => r.id === d.field)?.pick === 'many'
  const moved = (d: Draft) => draftMoved(trip, d)
  // 只有一個答案的先幫你選好；要比較的、後來被改過的，等人自己選
  const chosen = (d: Draft) => pick[d.id] ?? (moved(d) ? [] : many(d) ? d.options.map((_, n) => n) : d.options.length === 1 ? [0] : [])
  const put = (d: Draft, n: number) => { const c = chosen(d); setPick({ ...pick, [d.id]: c.includes(n) ? c.filter((x) => x !== n) : many(d) ? [...c, n] : [n] }) }
  const picks = list.map((d) => ({ id: d.id, options: chosen(d) })).filter((p) => p.options.length)
  const asks = only ? [] : rows.filter((r) => r.who === 'ask' && r.state === 'empty')
  useStore()
  const brain = brainOf(trip), live = isReal(brain)
  // 真的 Claude 什麼都查；模擬的只填得出手上有的
  const can = only ? [] : live ? canLook(trip).map((f) => ({ field: f.id, title: f.name })) : fillDrafts(trip).filter((d) => !isMeal(d)), real = only || live ? [] : needsReal(trip)
  if (only && !list.length && !lost.length) return null
  return <section class="card desk" aria-label="要你決定的">
    <h2 class="row"><span><Icon n="check" />{list.length || trips || sorts ? '要你決定的' : can.length ? 'AI 先做' : 'AI 查過了'}</span>{list.length > 0 && <small>{list.length} 件</small>}</h2>
    {list.map((d) => { const c = chosen(d), single = !many(d) && d.options.length === 1; return <article key={d.id} class={c.length ? 'on' : ''}>
      <header><Icon n={icon(d.field)} size={26} /><b>{d.title}</b>{single && <button role="switch" aria-checked={c.length > 0} aria-label={`採用${d.title}`} onClick={() => put(d, 0)}><span>{c.length ? <Icon n="check" size={18} /> : null}</span></button>}<button aria-label={`不用${d.title}`} onClick={() => act('draft.drop', { id: d.id })}><Icon n="close" size={18} /></button></header>
      {moved(d) && <p class="warn"><Icon n="alert" size={18} />填好之後有人改過，看一下再選</p>}
      {single ? <Detail trip={trip} d={d} n={0} /> : <div class="opts">{d.options.map((o, n) => <div key={n} class={c.includes(n) ? 'on' : ''}><button aria-pressed={c.includes(n)} onClick={() => put(d, n)}><span class="box">{c.includes(n) && <Icon n="check" size={18} />}</span><span><b>{o.label}</b>{o.note && <small>{o.note}</small>}</span></button>{many(d) ? <Sources list={o.sources} /> : <Detail trip={trip} d={d} n={n} />}</div>)}</div>}
      {d.why && <p class="hint">{d.why}</p>}
    </article> })}
    {list.length > 0 ? <button class="primary wide big" disabled={!picks.length} onClick={() => { if (act('draft.accept', { picks, sure: picks.some((p) => moved(list.find((d) => d.id === p.id)!)) })) setPick({}) }}><Icon n="check" size={28} />{picks.length > 1 ? `${picks.length} 件都照推薦` : picks.length ? '就這個' : '先選一個'}</button>
      : can.length > 0 && !brain?.running && <button class="primary wide big" onClick={() => void fillAi(trip)}><Icon n="chat" size={28} />{live ? 'Claude 上網查' : 'AI 先幫我填'} {can.length} 件</button>}
    {!only && brain?.running && <p class="tip" role="status"><Icon n="clock" size={20} />Claude 正在上網查，查好一批放一批。可以先去做別的</p>}
    {!list.length && can.length > 0 && !brain?.running && <p class="hint">{[...new Set(can.map((d) => (d.field.startsWith('offer:') ? '交通和住宿' : d.title)))].join('、')}。填好給你看過才算數</p>}
    {sorts > 0 && go && <div class="asks"><button onClick={() => go('sights')}><Icon n="heart" size={20} />丟進來的整理好了<small>{sorts} 個願望</small><Icon n="next" size={18} /></button></div>}
    {trips > 0 && go && <div class="asks"><button onClick={() => go('book')}><Icon n="book" size={20} />交通和住宿<small>{trips} 段有選項可以比</small><Icon n="next" size={18} /></button></div>}
    {meals > 0 && go && <div class="asks"><button onClick={() => go('daily')}><Icon n="food" size={20} />每一餐<small>{meals} 餐挑好了</small><Icon n="next" size={18} /></button></div>}
    {lost.length > 0 && <details class="more lost" open={!list.length && !can.length && !trips && !sorts}><summary><Icon n="alert" size={20} />查不到 {lost.length} 件，沒有亂猜<Icon n="next" size={18} /></summary>{lost.map((d) => <p key={d.id}><b>{d.title}</b><small>{d.why}</small></p>)}</details>}
    {asks.length > 0 && go && <div class="asks">{asks.map((r) => <button key={r.id} onClick={() => go(r.station)}><Icon n={icon(r.id)} size={20} />{r.name}<small>只有你知道</small><Icon n="next" size={18} /></button>)}</div>}
    {real.length > 0 && <p class="fine">{[...new Set(real)].join('、')}{brain ? '等 Claude 恢復再查' : '要接上真的 AI 才查得到'}{list.some((d) => d.sim) && '。上面是模擬的 AI 填的'}</p>}
  </section>
}
function Detail({ trip, d, n }: { trip: Trip; d: Draft; n: number }) {
  const o = d.options[n]!, does = effect(trip, d, n)
  const rule = o.calls.find((c) => c.name === 'entry.set')?.input as EntryRule | undefined
  const plan = o.calls.find((c) => c.name === 'plan.fill')?.input as { days: { kind: string; title: string }[] } | undefined
  // 當地怎麼移動：一站一張小圖，理由進去交通那一步看
  const rides = (o.calls.find((c) => c.name === 'best.set')?.input as { boards: Board[] } | undefined)?.boards
  return <>
    {!does ? <p class="warn"><Icon n="alert" size={18} />行程改過，這個用不上了</p>
      : rule ? <Rule r={rule} />
      : rides ? <p class="rides">{rides.map((b) => <span key={b.topic}><Icon n={rideIcon(b.pick)} size={22} />{trip.stops.find((s) => b.topic === `ride:${s.id}`)?.name}<b>{b.options.find((x) => x.id === b.pick)?.name}</b></span>)}</p>
      : plan ? <ol class="ahead">{plan.days.map((x, i) => <li key={i} class={x.kind}><Icon n={x.kind} size={18} /><b>{i + 1}</b><span>{x.title}</span></li>)}</ol>
      : <ul class="does">{does.map((s, i) => <li key={i}>{s}</li>)}</ul>}
    <Sources list={o.sources} />
  </>
}
/** 每一國一張入境小卡：一句結論加官網連結，讓人自己去確認。 */
export function EntryCards({ trip, edit }: { trip: Trip; edit: boolean }) {
  const list = entryPlaces(trip), [alter, setAlter] = useState(false)
  if (!list.length) return null
  return <section class="card entry" aria-label="入境規定"><h2 class="row"><span><Icon n="pass" />入境規定</span><button class="text" disabled={!edit} aria-expanded={alter} onClick={() => setAlter(!alter)}>{trip.passport}護照</button></h2>
    {alter && <><AddLine label="護照是哪一國的" placeholder="例如：日本" onAdd={(passport) => { const ok = act('trip.setPassport', { passport: passport.slice(0, 30) }); if (ok) setAlter(false); return ok }} /><p class="hint">換護照，規定要重查{trip.passport !== HOME_PASSPORT && '。手上只有台灣護照的資料'}</p></>}
    {list.map((p) => { const r = trip.entry[p]; return <article key={p}><h3>{placeOf(p).name}{r && <small>{md(r.checkedAt)} 查</small>}</h3>{r ? <><Rule r={r} /><Sources list={trip.sources[`entry:${p}`] ?? []} /></> : <p class="hint">{trip.drafts.some((d) => d.field === `entry:${p}` && d.options.length) ? 'AI 填好了，等你採用' : '還沒查到官方規定'}</p>}</article> })}
    <p class="hint">規定會變，出發前一週點官網再看一次</p>
  </section>
}
