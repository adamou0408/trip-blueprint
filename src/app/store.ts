import { useEffect, useState } from 'preact/hooks'
import { ActionError, createTrip, execute, type Ctx } from '../core/actions'
import { playExample } from '../core/examples'
import { dropShots, sweepShots } from './shots'
import type { Role, StationId, Trip } from '../core/types'

/** 第一輪資料只存在這支手機；第二輪改成呼叫伺服器，畫面不用改。 */
const KEY = 'trip-blueprint:v1'
interface State { trips: Trip[]; current: string | null; role: Role; toast: string; unsaved: boolean }
function load(): State {
  const empty: State = { trips: [], current: null, role: 'planner', toast: '', unsaved: false }
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(d?.trips) ? { ...empty, trips: d.trips.map((t: Trip) => ({ ...t, hopes: t.hopes ?? [] })), current: d.current ?? null } : empty
  } catch { return empty }
}
let state = load()
// 沒有行程在用的截圖，下次打開就清掉；當次還能復原
void sweepShots(state.trips.flatMap((t) => t.hopes.map((h) => h.shot)).filter(Boolean))
const subs = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  if ('trips' in patch || 'current' in patch) {
    try { localStorage.setItem(KEY, JSON.stringify({ trips: state.trips, current: state.current })); state.unsaved = false }
    catch { state.unsaved = true }
  }
  subs.forEach((f) => f())
}
export function useStore() {
  const [, tick] = useState(0)
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  return state
}
const ctx = (): Ctx => {
  const t = state.trips.find((x) => x.id === state.current)
  const me = state.role === 'planner' ? t?.members[0] : t?.members[1] ?? t?.members[0]
  return { actor: { id: me?.id ?? 'me', name: me?.name ?? '我', role: state.role }, via: 'screen', now: () => new Date().toISOString(), newId: () => crypto.randomUUID().slice(0, 8) }
}
let timer = 0
export function toast(text: string) { set({ toast: text }); clearTimeout(timer); timer = window.setTimeout(() => set({ toast: '' }), 2600) }

/** 畫面的每個按鈕都走這裡。回傳是否成功。 */
export function act(name: string, input: unknown = {}): boolean {
  const t = state.trips.find((x) => x.id === state.current)
  if (!t) return false
  try {
    const r = execute(t, name, input, ctx())
    if (r.trip !== t) set({ trips: state.trips.map((x) => (x.id === t.id ? r.trip : x)) })
    return true
  } catch (e) {
    if (!(e instanceof ActionError)) throw e
    toast(e.message)
    return false
  }
}
export const query = <T>(t: Trip, name: string, input: unknown = {}) => execute(t, name, input, ctx()).result as T
export function newTrip() { const t = createTrip({}, ctx()); set({ trips: [...state.trips, t], current: t.id, role: 'planner' }) }
export function openExample(id: string, until: StationId = 'daily') {
  set({ role: 'planner', current: null })
  const t = playExample(id, ctx(), until)
  set({ trips: [...state.trips, t], current: t.id })
}
export const openTrip = (id: string | null) => set({ current: id })
export const setRole = (role: Role) => set({ role })
/** 刪除只能由人在畫面上做，AI 沒有這個功能。 */
export function deleteTrip(id: string) {
  void dropShots(state.trips.find((t) => t.id === id)?.hopes.map((h) => h.shot).filter(Boolean) ?? [])
  set({ trips: state.trips.filter((t) => t.id !== id), current: null })
}
export function exportTrip(t: Trip) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(query(t, 'trip.export'), null, 2)], { type: 'application/json' }))
  a.href = url; a.download = `${t.name}.json`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
