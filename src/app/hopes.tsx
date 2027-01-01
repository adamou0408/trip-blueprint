import { useEffect, useState } from 'preact/hooks'
import { hints, hopeTitle, LEVEL_NAME, placesIn, type hopeList } from '../core/hopes'
import type { Hope, Trip } from '../core/types'
import { Icon } from './art'
import { useDraft } from './draft'
import { dropShots, loadShot, saveShot } from './shots'
import { act, query, toast } from './store'
import { AddLine, Fold } from './ui'
import { Mic } from './voice'

type Level = Hope['level']
const LEVELS: [Level, string][] = [['must', 'heart'], ['want', 'sights'], ['ref', 'link']]
const STATE = { placed: ['排進去了', 'ok'], picked: ['列入景點', 'mid'], open: ['還沒排', ''] } as const

function Shot({ id }: { id: string }) {
  const [src, set] = useState<string | null>('')
  useEffect(() => {
    let url = '', gone = false
    loadShot(id).then((b) => { if (gone) return; if (b) url = URL.createObjectURL(b); set(url || null) }, () => set(null))
    return () => { gone = true; if (url) URL.revokeObjectURL(url) }
  }, [id])
  return src === null ? <p class="hint">這張圖不在這支手機上</p> : src ? <img src={src} alt="參考截圖" /> : null
}
const Levels = ({ value, set }: { value: Level; set: (l: Level) => void }) => <div class="seg">{LEVELS.map(([l, i]) => <button type="button" key={l} aria-pressed={value === l} onClick={() => set(l)}><Icon n={i} size={18} />{LEVEL_NAME[l]}</button>)}</div>

function Row({ trip, h, edit }: { trip: Trip; h: ReturnType<typeof hopeList>[number]; edit: boolean }) {
  const [food, setFood] = useState(false)
  const have = new Set(trip.spots.map((s) => s.name))
  const names = hints(h).filter((n) => !have.has(n))
  const places = trip.stops.length ? [] : placesIn(h).filter((p) => !trip.shortlist.includes(p.id))
  const pick = (name: string) => act('hope.pick', { id: h.id, name, type: food ? 'food' : 'sight' })
  const [word, tone] = STATE[h.state]
  const host = h.url && new URL(h.url).hostname.replace(/^www\./, '')
  const title = hopeTitle(h)
  return <details class={`hope ${h.level}`}>
    <summary><Icon n={h.kind} size={22} /><span>{title}<small>{h.by}</small></span>{h.level !== 'ref' && <em class={tone}>{word}</em>}</summary>
    {h.shot && <Shot id={h.shot} />}
    {h.url && <a class="open" href={h.url} target="_blank" rel="noreferrer noopener"><Icon n="link" size={18} />{host}</a>}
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
  const [level, setLevel] = useState<Level>('want')
  const [busy, setBusy] = useState(false)
  const list = query<ReturnType<typeof hopeList>>(trip, 'hope.list')
  const lv = edit ? level : 'want'
  const add = () => { if (!v.trim()) return toast('先說一句話、貼連結或放截圖'); if (act('hope.add', { text: v.trim(), level: lv })) { set(''); setLevel('want') } }
  const image = async (el: HTMLInputElement) => {
    const f = el.files?.[0]
    el.value = ''
    if (!f) return
    setBusy(true)
    try { const shot = await saveShot(f); if (act('hope.add', { shot, text: v.trim(), level: lv })) { set(''); setLevel('want') } else void dropShots([shot]) }
    catch { toast('這張圖存不進去，換一張試試') }
    setBusy(false)
  }
  const sum = list.filter((h) => h.level !== 'ref')
  return <Fold title={`許願清單${list.length ? `（${list.length}）` : ''}`} icon="heart" open={open}><div class="hopes">
    {sum.length > 0 && <div class="bar"><i style={{ left: 0, width: `${(sum.filter((h) => h.state === 'placed').length / sum.length) * 100}%`, background: 'var(--leaf)' }} /></div>}
    {LEVELS.map(([l]) => list.filter((h) => h.level === l).map((h) => <Row key={h.id} trip={trip} h={h} edit={edit} />))}
    <form class="wishbox" onSubmit={(e) => { e.preventDefault(); add() }}>
      <textarea aria-label="許願或參考" rows={2} maxLength={2000} value={v} placeholder="想看雪、貼連結、貼別人的行程" onInput={(e) => set(e.currentTarget.value)} />
      {old && v && <small class="kept">上次打到一半，幫你留著</small>}
      {edit && <Levels value={level} set={setLevel} />}
      <div class="row"><Mic label="用說的許願" onText={(x) => set((v + x).slice(0, 2000))} /><label class="mic"><Icon n="shot" /><span class="sr">放截圖</span><input type="file" accept="image/*" disabled={busy} onChange={(e) => void image(e.currentTarget)} /></label><button class="primary" disabled={busy}><Icon n="plus" />放進清單</button></div>
    </form>
    <p class="fine">只存在這支手機。截圖先遮住姓名和訂位代號。</p>
  </div></Fold>
}
