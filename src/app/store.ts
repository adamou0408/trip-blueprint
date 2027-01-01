import { useEffect, useState } from 'preact/hooks'
import { ActionError, confirm, createTrip, execute, type Ctx, type Preview } from '../core/actions'
import { playExample } from '../core/examples'
import { dropShots, sweepShots } from './shots'
import { ids, newSeed } from '../core/ids'
import * as cloud from './cloud'
import type { Role, StationId, Trip } from '../core/types'

/** 第一輪資料只存在這支手機；第二輪改成呼叫伺服器，畫面不用改。 */
const KEY = 'trip-blueprint:v1'
interface State { trips: Trip[]; current: string | null; role: Role; toast: string; unsaved: boolean; cloud: boolean; waiting: number }
function load(): State {
  const empty: State = { trips: [], current: null, role: 'planner', toast: '', unsaved: false, cloud: false, waiting: 0 }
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
const ctx = (seed = newSeed()): Ctx => {
  const t = state.trips.find((x) => x.id === state.current)
  const me = state.role === 'planner' ? t?.members[0] : t?.members[1] ?? t?.members[0]
  return { actor: { id: me?.id ?? 'me', name: me?.name ?? '我', role: state.role }, via: 'screen', now: () => new Date().toISOString(), newId: ids(seed) }
}
let timer = 0
export function toast(text: string) { set({ toast: text }); clearTimeout(timer); timer = window.setTimeout(() => set({ toast: '' }), 2600) }

/** 畫面的每個按鈕都走這裡。回傳是否成功。 */
export function act(name: string, input: unknown = {}): boolean {
  const t = state.trips.find((x) => x.id === state.current)
  if (!t) return false
  try {
    const seed = newSeed()
    const r = execute(t, name, input, ctx(seed))
    if (r.trip !== t) { set({ trips: state.trips.map((x) => (x.id === t.id ? r.trip : x)) }); cloud.push(t.id, { name, input, seed }) }
    return true
  } catch (e) {
    if (!(e instanceof ActionError)) throw e
    toast(e.message)
    return false
  }
}
export const aiCtx = (seed?: string): Ctx => ({ ...ctx(seed), via: 'ai' })
/** 人看過 AI 的提案後按下確認，整批一起寫入。 */
export function confirmAi(p: Preview): boolean {
  const t = state.trips.find((x) => x.id === state.current)
  if (!t) return false
  const seed = newSeed()
  try {
    const next = confirm(t, p, aiCtx(seed))
    set({ trips: state.trips.map((x) => (x.id === t.id ? next : x)) })
    cloud.push(t.id, { calls: p.calls, version: p.version, seed })
    return true
  } catch (e) { if (!(e instanceof ActionError)) throw e; toast(e.message); return false }
}
export const query = <T>(t: Trip, name: string, input: unknown = {}) => execute(t, name, input, ctx()).result as T
/** 有通行碼就建在伺服器，其他旅行留在這支手機。 */
export async function newTrip() {
  if (state.cloud && cloud.code()) {
    try { const t = await cloud.create(); return set({ trips: [...state.trips, t], current: t.id, role: 'planner' }) }
    catch (e) { return toast(e instanceof cloud.Refused ? e.message : '現在連不上，等一下再試') }
  }
  const t = createTrip({}, ctx()); set({ trips: [...state.trips, t], current: t.id, role: 'planner' })
}
export function openExample(id: string, until: StationId = 'daily') {
  set({ role: 'planner', current: null })
  const t = playExample(id, ctx(), until)
  set({ trips: [...state.trips, t], current: t.id })
}
export const openTrip = (id: string | null) => { set({ current: id }); if (id) cloud.pull(id) }
export const setRole = (role: Role) => set({ role })
/** 刪除只能由人在畫面上做，AI 沒有這個功能。 */
export async function deleteTrip(id: string) {
  try { await cloud.remove(id) } catch { return toast('現在連不上，還沒刪除') }
  void dropShots(state.trips.find((t) => t.id === id)?.hopes.map((h) => h.shot).filter(Boolean) ?? [])
  set({ trips: state.trips.filter((t) => t.id !== id), current: null })
}
export function exportTrip(t: Trip) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(query(t, 'trip.export'), null, 2)], { type: 'application/json' }))
  a.href = url; a.download = `${t.name}.json`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 伺服器的行程加上還沒送出的修改，重新算一次畫面。 */
cloud.start({
  ready: (open) => { if (open) set({ cloud: true }); if (state.current) cloud.pull(state.current) },
  waiting: (waiting) => { if (waiting !== state.waiting) set({ waiting }) },
  refused: toast,
  merge(server, pending) {
    let t = server
    for (const p of pending) { const c = { ...ctx(p.seed), ...actorOf(t) }; try { t = 'calls' in p ? confirm(t, { calls: p.calls, version: t.version, summaries: [], changes: [] }, { ...c, via: 'ai' }) : execute(t, p.name, p.input, c).trip } catch { /* 伺服器會再判斷一次 */ } }
    set({ trips: state.trips.map((x) => (x.id === t.id ? t : x)) })
  },
})
function actorOf(t: Trip) { const m = t.members[0]; return { actor: { id: m?.id ?? 'me', name: m?.name ?? '我', role: 'planner' as Role } } }
