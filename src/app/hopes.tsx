import { useRef, useState } from 'preact/hooks'
import { hints, hopeTitle, LEVEL_NAME, placesIn, type hopeList } from '../core/hopes'
import { asideOf, clean, isSource, isSortField, oneWish, sortDrafts, sortField } from '../core/sort'
import type { Hope, Trip } from '../core/types'
import { Icon } from './art'
import { useDraft } from './draft'
import { dropShots, saveShot } from './shots'
import { Shot, SortCard } from './sort'
import { act, brainOf, fillAi, isReal, query, sortAi, toast } from './store'
import { AddLine, Fold } from './ui'
import { Mic } from './voice'

type Level = Hope['level']
const LEVELS: [Level, string][] = [['must', 'heart'], ['want', 'sights'], ['ref', 'link']]
const STATE = { placed: ['排進去了', 'ok'], picked: ['列入景點', 'mid'], open: ['還沒排', ''] } as const

const Levels = ({ value, set }: { value: Level; set: (l: Level) => void }) => <div class="seg">{LEVELS.map(([l, i]) => <button type="button" key={l} aria-pressed={value === l} onClick={() => set(l)}><Icon n={i} size={18} />{LEVEL_NAME[l]}</button>)}</div>

function Row({ trip, h, edit }: { trip: Trip; h: ReturnType<typeof hopeList>[number]; edit: boolean }) {
  const [food, setFood] = useState(false)
  const have = new Set(trip.spots.map((s) => s.name))
  const names = hints(h).filter((n) => !have.has(n))
  const places = trip.stops.length ? [] : placesIn(h).filter((p) => !trip.shortlist.includes(p.id))
  const pick = (name: string) => act('hope.pick', { id: h.id, name, type: food ? 'food' : 'sight' })
  const [word, tone] = STATE[h.state]
  const host = h.url && new URL(h.url).hostname.replace(/^www\./, '')
  const title = hopeTitle(h), source = isSource(trip, h), from = h.from && trip.hopes.find((x) => x.id === h.from)
  const waiting = source && !trip.drafts.some((d) => d.field === sortField(h.id)), can = waiting && sortDrafts(trip).some((d) => d.field === sortField(h.id))
  return <details class={`hope ${h.level}`}>
    <summary><Icon n={h.type === 'food' ? 'food' : h.kind} size={22} /><span>{title}{asideOf(h.quote) && <small class="aside">{asideOf(h.quote)}</small>}<small>{h.sim ? '示範，不是圖裡的' : from ? `從「${hopeTitle(from)}」` : h.by}</small></span>{h.sorted ? <em class="ok">看過了</em> : waiting ? <em class="mid">還沒整理</em> : h.level !== 'ref' && <em class={tone}>{word}</em>}</summary>
    {h.shot && <Shot id={h.shot} />}
    {h.url && <a class="open" href={h.url} target="_blank" rel="noreferrer noopener"><Icon n="link" size={18} />{host}</a>}
    {h.quote && h.quote !== h.text && <p class="quote">{h.quote}</p>}
    {edit && waiting && (can ? <button class="wide" onClick={sortAi}><Icon n="chat" />幫我整理</button> : h.url && !h.shot && isReal(brainOf(trip)) ? <button class="wide" disabled={brainOf(trip)!.running} onClick={() => void fillAi(trip, `sort:${h.id}`)}><Icon n="chat" />{brainOf(trip)!.running ? 'Claude 正在看' : '請 Claude 看這個網頁'}</button> : h.url ? <p class="hint">網頁要接上真的 AI 才讀得到。先把裡面的字複製，貼進來就能整理。</p> : null)}
    {edit && <>
      <Levels value={h.level} set={(level) => act('hope.update', { id: h.id, level })} />
      {places.length > 0 && <div class="chips">{places.map((p) => <button key={p.id} onClick={() => (trip.shortlist.length === 3 ? toast('最多留三個，先拿掉一個') : act('place.shortlist', { places: [...trip.shortlist, p.id] }))}><Icon n="pick" size={18} />候選：{p.name}</button>)}</div>}
      <p class="hint">裡面想去哪？點一下變成景點</p>
      <div class="seg"><button aria-pressed={!food} onClick={() => setFood(false)}><Icon n="sights" size={18} />景點</button><button aria-pressed={food} onClick={() => setFood(true)}><Icon n="food" size={18} />餐廳</button></div>
      {names.length > 0 && <div class="chips">{names.map((n) => <button key={n} onClick={() => pick(n)}><Icon n="plus" size={18} />{n}</button>)}</div>}
      <AddLine label="從這裡挑" draft={`pick${h.id}`} placeholder="名稱" onAdd={pick} />
      <div class="tools"><button aria-pressed={h.done} onClick={() => act('hope.update', { id: h.id, done: !h.done })}><Icon n="check" />{h.done ? '取消滿足' : '已經滿足'}</button><button aria-label={`拿掉${title}`} onClick={() => act('hope.remove', { id: h.id })}><Icon n="trash" /></button></div>
    </>}
  </details>
}
/** 許願和參考來源放同一份清單，由規劃者標重要程度。 */
export function Hopes({ trip, edit, open = false }: { trip: Trip; edit: boolean; open?: boolean }) {
  const [v, set, old] = useDraft(`${trip.id}/hope`)
  const [busy, setBusy] = useState(false), [over, setOver] = useState(false), top = useRef<HTMLDivElement>(null)
  const list = query<ReturnType<typeof hopeList>>(trip, 'hope.list')
  const ready = edit ? trip.drafts.filter((d) => isSortField(d.field)) : [], found = ready.reduce((n, d) => n + d.options.length, 0)
  const [start] = useState(open || found > 0)
  /** 丟進來之後：看得懂的馬上整理成草稿，看不懂的先記下來。 */
  const sort = (link: boolean) => { if (sortAi()) requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })); else if (link) toast('連結記下來了，內容要真的 AI 才讀得到') }
  const add = () => {
    const text = clean(v)
    if (!text) return toast('先說一句話、貼連結或放截圖')
    const one = oneWish(text)
    if (one) { if (act('hope.add', { text: one.text, type: one.type, quote: one.quote === one.text ? '' : one.quote, level: edit ? one.level : 'want' })) set(''); return }
    if (act('hope.add', { text, level: edit ? 'ref' : 'want' })) { set(''); if (edit) sort(/https?:\/\//i.test(text)) }
  }
  const images = async (files: File[]) => {
    const pics = files.filter((f) => f.type.startsWith('image/')).slice(0, 10)
    if (!pics.length) return
    setBusy(true)
    let n = 0
    for (const f of pics) {
      try { const shot = await saveShot(f); if (act('hope.add', { shot, level: edit ? 'ref' : 'want' })) n++; else void dropShots([shot]) }
      catch { toast('這張圖存不進去，換一張試試') }
    }
    setBusy(false)
    if (n && edit) sort(false)
  }
  const sum = list.filter((h) => h.level !== 'ref')
  return <Fold title={`許願清單${found ? `，整理好 ${found} 個` : list.length ? `（${list.length}）` : '，丟進來就好'}`} icon="heart" open={start}><div class="hopes" ref={top}>
    {ready.map((d) => <SortCard key={d.id} trip={trip} d={d} />)}
    {sum.length > 0 && <div class="bar"><i style={{ left: 0, width: `${(sum.filter((h) => h.state === 'placed').length / sum.length) * 100}%`, background: 'var(--leaf)' }} /></div>}
    {LEVELS.map(([l]) => list.filter((h) => h.level === l).map((h) => <Row key={h.id} trip={trip} h={h} edit={edit} />))}
    <form class={`wishbox ${over ? 'over' : ''}`} onSubmit={(e) => { e.preventDefault(); add() }} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const d = e.dataTransfer, t = d?.getData('text/uri-list') || d?.getData('text/plain'); if (d?.files.length) void images([...d.files]); else if (t) set(`${v} ${t}`.trim().slice(0, 2000)) }}>
      <textarea aria-label="許願或參考" rows={3} maxLength={2000} value={v} placeholder="貼別人的行程、貼連結，或說一句想做什麼" onInput={(e) => set(e.currentTarget.value)} onPaste={(e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void images(f) } }} />
      {v.length >= 2000 && <small class="kept">太長了，先放這些，剩下的再貼一次</small>}
      {old && v && <small class="kept">上次打到一半，幫你留著</small>}
      <div class="row"><Mic label="用說的許願" onText={(x) => set((v + x).slice(0, 2000))} /><label class="mic"><Icon n="shot" /><span class="sr">放截圖</span><input type="file" accept="image/*" multiple disabled={busy} onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void images(f) }} /></label><button class="primary" disabled={busy}><Icon n="plus" />放進清單</button></div>
    </form>
    <p class="fine">截圖只存在這支手機，不會分享出去。先遮住姓名和訂位代號。</p>
  </div></Fold>
}
