import { useEffect, useState } from 'preact/hooks'
import { LEVEL_NAME } from '../core/hopes'
import type { Draft, Hope, Trip } from '../core/types'
import { Icon } from './art'
import { loadShot } from './shots'
import { act } from './store'

export function Shot({ id }: { id: string }) {
  const [src, set] = useState<string | null>('')
  useEffect(() => {
    let url = '', gone = false
    loadShot(id).then((b) => { if (gone) return; if (b) url = URL.createObjectURL(b); set(url || null) }, () => set(null))
    return () => { gone = true; if (url) URL.revokeObjectURL(url) }
  }, [id])
  return src === null ? <p class="hint">這張圖不在這支手機上</p> : src ? <img src={src} alt="參考截圖" /> : null
}
type Level = Hope['level']
const NEXT: Record<Level, Level> = { want: 'must', must: 'ref', ref: 'want' }
const ICON: Record<Level, string> = { must: 'heart', want: 'sights', ref: 'link' }
/** 丟進來的東西整理好了：不要的點掉，重要程度點一下就換，一次採用。 */
export function SortCard({ trip, d }: { trip: Trip; d: Draft }) {
  const rows = d.options.map((o) => o.calls.find((c) => c.name === 'hope.add')!.input as { text: string; level?: Level; type?: string; sim?: true }), demo = rows.some((r) => r.sim)
  // 示範的名字不是真的看到的，不先幫人勾
  const [on, setOn] = useState<number[]>(demo ? [] : rows.map((_, n) => n)), [lv, setLv] = useState<Record<number, Level>>({})
  const h = trip.hopes.find((x) => d.field === `sort:${x.id}`), level = (n: number) => lv[n] ?? rows[n]!.level ?? 'want'
  const drop = () => act('draft.drop', { id: d.id })
  return <section class="sortcard" aria-label={`整理「${d.title}」`}>
    <header><Icon n={h?.kind ?? 'chat'} size={24} /><b>{rows.length ? `找到 ${rows.length} 個` : '這個讀不到'}<small>{d.title}</small></b><button aria-label={`不用整理「${d.title}」`} onClick={drop}><Icon n="close" size={18} /></button></header>
    {h?.shot && <Shot id={h.shot} />}
    {demo && <p class="demo"><Icon n="alert" size={18} />示範：名字是借來的，不是圖裡的。現在可以長按截圖，複製文字貼進來</p>}
    {rows.length > 0 && <ul>{rows.map((r, n) => { const yes = on.includes(n), l = level(n), q = d.options[n]!.note; return <li key={n} class={yes ? 'on' : ''}>
      <button role="checkbox" aria-checked={yes} aria-label={r.text} onClick={() => setOn(yes ? on.filter((x) => x !== n) : [...on, n])}><span class="box">{yes && <Icon n="check" size={18} />}</span><Icon n={r.type === 'food' ? 'food' : 'sights'} size={20} /><span><b>{r.text}</b>{q && q !== r.text && <small>{q}</small>}</span></button>
      {yes && <button class={`lv ${l}`} aria-label={`${r.text}：${LEVEL_NAME[l]}，點一下換`} onClick={() => setLv({ ...lv, [n]: NEXT[l] })}><Icon n={ICON[l]} size={16} />{LEVEL_NAME[l]}</button>}</li> })}</ul>}
    {d.why && !demo && <p class="hint">{d.why}</p>}
    {rows.length > 0 && <button class="primary wide" disabled={!on.length} onClick={() => act('draft.accept', { picks: [{ id: d.id, options: [...on].sort((a, b) => a - b), levels: Object.fromEntries(on.map((n) => [n, level(n)])) }] })}><Icon n="check" />{on.length ? `放進清單 ${on.length} 個` : '先點要的'}</button>}
    {d.sim && !demo && <p class="fine">照規則拆的，還不是真的 AI</p>}
  </section>
}
