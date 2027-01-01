import type { ComponentChildren } from 'preact'
import type { CostKey, Range, Trip } from '../core/types'
import { Icon } from './art'
import { useDraft } from './draft'
import { act, useStore } from './store'
import { Mic } from './voice'

export const wan = (n: number) => (n >= 10000 ? `${+(n / 10000).toFixed(n < 100000 ? 1 : 0)}萬` : n.toLocaleString('en-US'))
export const span = (r: Range) => (r[0] === r[1] ? wan(r[0]) : `${wan(r[0])}–${wan(r[1])}`)
export const COST_COLOR: Record<CostKey, string> = { move: 'var(--blue)', stay: 'var(--violet)', food: 'var(--sun)', wear: 'var(--leaf)', ticket: 'var(--coral)', other: 'var(--mute)' }

/** 同一把尺的區間長條；越短越確定。mark 是預算上限。 */
export function Bar({ r, max, color = 'var(--sea)', mark }: { r: Range; max: number; color?: string; mark?: number | null }) {
  const p = (n: number) => `${Math.min(100, (n / max) * 100)}%`
  return <div class="bar"><i style={{ left: p(r[0]), width: `max(6px, ${((r[1] - r[0]) / max) * 100}%)`, background: color }} />{mark ? <b style={{ left: p(mark) }} /> : null}</div>
}
export function Stepper({ icon, label, value, min = 0, max, onChange }: { icon: string; label: string; value: number; min?: number; max: number; onChange: (n: number) => void }) {
  return (
    <div class="stepper">
      <Icon n={icon} size={34} /><span>{label}</span>
      <div><button aria-label={`${label}少一位`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon n="minus" /></button><b aria-live="polite">{value}</b><button aria-label={`${label}多一位`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon n="plus" /></button></div>
    </div>
  )
}
export function Checks({ trip, list }: { trip: Trip; list: { id: string; text: string; group?: string; due?: string }[] }) {
  return (
    <div class="checks">
      {list.map((c) => {
        const on = !!trip.checks[c.id]
        return <button key={c.id} role="checkbox" aria-checked={on} class={on ? 'on' : ''} onClick={() => act('check.set', { id: c.id, done: !on })}><span class="box">{on && <Icon n="check" size={18} />}</span><span>{c.due && <small class="duedate">{c.due}</small>}{c.text}</span>{c.group && <Icon n={c.group} size={18} />}</button>
      })}
    </div>
  )
}
export const Card = ({ title, icon, children, cls = '' }: { title?: string; icon?: string; children: ComponentChildren; cls?: string }) => (
  <section class={`card ${cls}`}>{title && <h2>{icon && <Icon n={icon} />}{title}</h2>}{children}</section>
)
/** 收起來的內容：需要時才打開，畫面只留一件主要的事。 */
export const Fold = ({ title, icon, children, open = false }: { title: string; icon?: string; children: ComponentChildren; open?: boolean }) => <details class="card fold" open={open}><summary>{icon && <Icon n={icon} />}<b>{title}</b><Icon n="next" size={18} /></summary>{children}</details>
/** 送出後才清空，失敗時保留已經打的字。 */
export function AddLine({ placeholder, onAdd, label, draft }: { placeholder: string; label: string; /** 同名的欄位有好幾個時，用來分開 */ draft?: string; onAdd: (v: string) => boolean }) {
  const [v, set, old] = useDraft(`${useStore().current}/${draft ?? label}`)
  return <form class="add" onSubmit={(e) => { e.preventDefault(); if (v.trim() && onAdd(v.trim())) set('') }}><input aria-label={label} value={v} maxLength={60} placeholder={placeholder} onInput={(e) => set(e.currentTarget.value)} /><Mic label={`用說的${label}`} onText={(x) => set((v + x).slice(0, 60))} /><button aria-label={label}><Icon n="plus" /></button>{old && v && <small class="kept">上次打到一半，幫你留著</small>}</form>
}
export const guess = (t: string) => (/餐|吃|市場|夜市/.test(t) ? 'food' : /火車|飛|搭|開車|機場|公車|車站|回家|出發/.test(t) ? 'move' : /入住|退房|旅館|民宿/.test(t) ? 'stay' : /休息|午睡/.test(t) ? 'rest' : /明天|家長會/.test(t) ? 'chat' : 'main')
export const driveLink = (q: string) => `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(q)}`
export const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
