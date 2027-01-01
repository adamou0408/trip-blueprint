import { useEffect, useState } from 'preact/hooks'
import { ActionError, confirm, createTrip, draftEffect, execute, oldWish, seenOf, upgrade, type Ctx, type Preview } from '../core/actions'
import { playExample } from '../core/examples'
import { simulated, talk, type Turn } from '../core/chat'
import { fillDrafts } from '../core/helper'
import { sortDrafts } from '../core/sort'
import { type Festival } from '../core/festivals'
import { applyHabits, type Habit } from '../core/habits'
import { addDays } from '../core/road'
import { fieldsOf, ownScreen } from '../core/spec'
import { moodOf } from '../core/mood'
import { copyShared, shareOf, type Shared } from '../core/share'
import { dropDrafts } from './draft'
import { dropShots, sweepShots } from './shots'
import { ids, newSeed } from '../core/ids'
import * as cloud from './cloud'
import type { Draft, Role, Trip } from '../core/types'

/** 第一輪資料只存在這支手機；第二輪改成呼叫伺服器，畫面不用改。 */
const KEY = 'trip-blueprint:v1'
interface State { trips: Trip[]; current: string | null; role: Role; toast: string; /** 剛存好的那一步，可以馬上復原 */ saved: { id: string; text: string } | null; unsaved: boolean; cloud: boolean; /** 伺服器接上真的 Claude 了 */ ai: boolean; /** 這一趟的 Claude 現在怎樣；null 是用模擬的 */ brain: (cloud.Brain & { trip: string }) | null; waiting: number; /** 模擬家人的手機時，是哪一位 */ as: string | null; habits: Habit[]; shared: Shared | null; /** 正在看哪個節慶，還沒開始規劃 */ festival: Festival | null; /** 準備傳出去的連結 */ link: { url: string; text: string } | null; clock: { trip: string; at: string } | null }
function load(): State {
  const empty: State = { trips: [], current: null, role: 'planner', toast: '', saved: null, unsaved: false, cloud: false, ai: false, brain: null, waiting: 0, as: null, habits: [], shared: null, festival: null, link: null, clock: null }
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(d?.trips) ? { ...empty, trips: d.trips.map(upgrade), habits: Array.isArray(d.habits) ? d.habits.map((h: Habit) => (h.id === 'wish' ? { ...h, wishes: h.wishes ?? oldWish(h) } : h)) : [], current: d.current ?? null } : empty
  } catch { return empty }
}
let state = load()
const seat = (id: string | null) => { const as = (id && cloud.who(id)) || null; return { as, role: (as ? 'companion' : 'planner') as Role } }
state = { ...state, ...seat(state.current) }
// 沒有行程在用的截圖，下次打開就清掉；當次還能復原
void sweepShots(state.trips.flatMap((t) => t.hopes.map((h) => h.shot)).filter(Boolean))
const subs = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  if ('trips' in patch || 'current' in patch || 'habits' in patch) {
    try { localStorage.setItem(KEY, JSON.stringify({ trips: state.trips, current: state.current, habits: state.habits })); state.unsaved = false }
    catch { state.unsaved = true }
  }
  subs.forEach((f) => f())
}
export function useStore() {
  const [, tick] = useState(0)
  useEffect(() => { const f = () => tick((n) => n + 1); subs.add(f); f(); /* 訂閱前就有的變化也要補上 */ return () => { subs.delete(f) } }, [])
  return state
}
const ctx = (seed = newSeed()): Ctx => {
  const t = state.trips.find((x) => x.id === state.current)
  const me = state.role === 'planner' ? t?.members[0] : t?.members.find((m) => m.id === state.as)
  return { actor: { id: me?.id ?? 'me', name: me?.name ?? '我', role: state.role }, via: 'screen', now: () => new Date().toISOString(), newId: ids(seed) }
}
let timer = 0
export function toast(text: string) { set({ toast: text }); clearTimeout(timer); timer = window.setTimeout(() => set({ toast: '' }), 2600) }

let savedTimer = 0
/** 每改一次就說存好了，旁邊就能復原。 */
function savedNow(t: Trip) {
  const l = t.log.at(-1)!
  set({ saved: { id: l.undoes || l.action === 'trip.restore' ? '' : l.id, text: l.summary } }); clearTimeout(savedTimer); savedTimer = window.setTimeout(() => set({ saved: null }), 5000)
}
/** 換頁就收起來，不蓋住下一頁的按鈕；要復原還有修改紀錄。 */
export const hideSaved = () => { clearTimeout(savedTimer); if (state.saved) set({ saved: null }) }
/** 畫面的每個按鈕都走這裡。回傳是否成功。 */
export function act(name: string, input: unknown = {}): boolean {
  const t = state.trips.find((x) => x.id === state.current)
  if (!t) return false
  try {
    const seed = newSeed()
    const c = ctx(seed), seen = seenOf(t, c.actor.id)
    const r = execute(t, name, input, c)
    if (r.trip !== t) { set({ trips: state.trips.map((x) => (x.id === t.id ? r.trip : x)) }); cloud.push(t.id, { name, input, seed, seen }) }
    // AI 填草稿還不算數，不用說存好了
    if (r.trip !== t && name !== 'draft.submit') savedNow(r.trip)
    // 假裝旅途中：做完一件，時間跳到下一件之前
    if (name === 'item.mark' && state.clock?.trip === t.id) setClock(r.trip, Math.round((Date.parse(state.clock.at.slice(0, 10)) - Date.parse(t.start)) / 864e5) + 1)
    return true
  } catch (e) {
    if (!(e instanceof ActionError)) throw e
    toast(e.message)
    return false
  }
}
/** 現在是誰在看：模擬家人手機時是那一位，不然是開團的人。 */
export const myId = (t: Trip) => (state.role === 'planner' ? t.members[0]!.id : state.as ?? t.members[0]!.id)
export const aiCtx = (seed?: string): Ctx => ({ ...ctx(seed), via: 'ai' })
/** 人看過 AI 的提案後按下確認，整批一起寫入。 */
export function confirmAi(p: Preview): boolean {
  const t = state.trips.find((x) => x.id === state.current)
  if (!t) return false
  const seed = newSeed()
  try {
    const next = confirm(t, p, aiCtx(seed))
    set({ trips: state.trips.map((x) => (x.id === t.id ? next : x)) })
    savedNow(next)
    cloud.push(t.id, { calls: p.calls, version: p.version, seed })
    return true
  } catch (e) { if (!(e instanceof ActionError)) throw e; toast(e.message); return false }
}
/** 模擬的 AI 把缺的格子先填成草稿；真的 AI 從伺服器的 MCP 進來，走同一個功能。 */
export const askAi = (t: Trip) => act('draft.submit', { drafts: fillDrafts(t) })
/** 這一趟現在是不是真的 Claude。 */
export const brainOf = (t: Trip) => (state.ai && state.brain?.trip === t.id && state.brain.state !== 'off' ? state.brain : null)
export const isReal = (b: cloud.Brain | null) => b?.state === 'on' || b?.state === 'near'
const setBrain = (id: string, b: cloud.Brain) => { const was = state.brain; if (was?.trip !== id || was.state !== b.state || was.running !== b.running || was.note !== b.note) set({ brain: { ...b, trip: id } }) }
/** 看看額度還有沒有、查完了沒。 */
export async function seeBrain(id: string | null) {
  if (!state.ai || !id || !cloud.linked(id)) return
  const was = state.brain?.trip === id && state.brain.running
  try { const b = await cloud.brain(id); if (state.current !== id) return; setBrain(id, b); if (was && !b.running) { cloud.pull(id); if (b.note) toast(b.note) } } catch { /* 下次再看 */ }
}
/** 跟 AI 說話：存在伺服器的問真的 Claude，其他的用模擬的。 */
export async function askChat(t: Trip, text: string, before: { me: boolean; text: string }[]): Promise<Turn> {
  const at = clock(t).at
  if (brainOf(t)) try {
    const r = await cloud.chat(t.id, { text, at, before: before.slice(-6).map(({ me, text }) => ({ me, text })) })
    setBrain(t.id, { ...state.brain!, state: r.state })
    if (r.turn.preview && r.turn.preview.version !== state.trips.find((x) => x.id === t.id)?.version) cloud.pull(t.id)
    return r.turn
  } catch (e) { if (e instanceof cloud.Refused) throw e; setBrain(t.id, { ...state.brain!, state: 'down' }) }
  return talk(state.trips.find((x) => x.id === t.id) ?? t, text, simulated, aiCtx(), at)
}
/** 請 AI 填缺的：真的 Claude 在伺服器上網查，查好一批放一批；用不了就先用模擬的。 */
export async function fillAi(t: Trip, field?: string) {
  if (!isReal(brainOf(t))) return askAi(t)
  try { const b = await cloud.lookUp(t.id, field); setBrain(t.id, b); if (b.note) toast(b.note) } catch (e) { sorry(e) }
}
/** 走到哪一步，那一步還空著的先填成草稿。同一格只主動填一次，人不要就不再塞。 */
const stepFills = (id: string, field: string) => !ownScreen(field) || (id === 'daily' && field.startsWith('meal:')) || (id === 'book' && field.startsWith('offer:'))
const offered = new Set<string>()
export function fillStep(t: Trip, id: string) {
  // 真的 Claude 在的時候不先放示範的，不然那一格會被當成填好了；要花錢的查詢只有人按了才送
  if (isReal(brainOf(t)) || (state.ai && cloud.linked(t.id) && state.brain?.trip !== t.id)) return
  const at = new Map(fieldsOf(t).map((f) => [f.id, f.station as string])), list = fillDrafts(t).filter((d) => at.get(d.field) === id && stepFills(id, d.field) && !offered.has(`${t.id}/${d.field}`))
  list.forEach((d) => offered.add(`${t.id}/${d.field}`))
  if (list.length) act('draft.submit', { drafts: list })
}
/** 丟進來的東西整理成草稿。回傳整理出幾份；真的 AI 一樣從 MCP 交進來。 */
export const sortAi = (): number => { const drafts = sortDrafts(cur()); return drafts.length && act('draft.submit', { drafts }) ? drafts.length : 0 }
export const effect = (t: Trip, d: Draft, n: number) => draftEffect(t, d, n, ctx())
export const query = <T>(t: Trip, name: string, input: unknown = {}) => execute(t, name, input, ctx()).result as T
/** 有通行碼就建在伺服器，其他旅行留在這支手機。 */
export async function newTrip() {
  if (state.cloud && cloud.code()) {
    try { const t = await cloud.create(); set({ trips: [...state.trips, t], current: t.id, role: 'planner', as: null }); void seeBrain(t.id); recall(); return stamp() }
    catch (e) { return toast(e instanceof cloud.Refused ? e.message : '現在連不上，等一下再試') }
  }
  const t = createTrip({}, ctx()); set({ trips: [...state.trips, t], current: t.id, role: 'planner', as: null })
  recall(); stamp()
}
const cur = () => state.trips.find((x) => x.id === state.current)!
/** 帶入記得的習慣。 */
const recall = () => applyHabits(state.habits, (name, input) => { act(name, input); return cur() })
/** 從節慶開始：地點、日期、願望先填好，都還能改。 */
export async function startFestival(f: Festival) {
  const before = state.current
  await newTrip()
  if (state.current === before) return
  blank = ''
  set({ festival: null })
  act('trip.rename', { name: f.name })
  act('trip.setBasics', { days: f.days })
  act('place.choose', { place: f.place, reason: `想去${f.name}` })
  // 節慶和地點、日期綁在一起，一次帶好
  act('stops.set', { stops: [{ ...cur().stops[0]!, name: f.near[0]! }] })
  act('trip.setStart', { start: f.from })
  act('hope.add', { text: f.wish, level: 'must' })
}
export const lookOf = (t: Trip) => moodOf(t).look
/** 看範例只是看看，和打開別人的分享一樣，按了複製才會存。 */
export const openExample = (id: string) => { sharedToken = ''; openShared({ ...shareOf(playExample(id, ctx(), 'daily'), true), id: `example-${id}` }) }
export const openFestival = (festival: Festival | null) => set({ festival })
/** 剛開的空白旅行，什麼都沒改就離開，不留下來佔位子。 */
let blank = ''
const stamp = () => { const t = cur(); blank = `${t.id}@${t.version}` }
function sweep() {
  const t = state.trips.find((x) => `${x.id}@${x.version}` === blank)
  blank = ''
  if (t) { set({ trips: state.trips.filter((x) => x !== t), current: null }); void cloud.remove(t.id).catch(() => {}) }
}
export const openTrip = (id: string | null) => { sweep(); set({ saved: null, current: id, ...seat(id) }); if (id) { cloud.pull(id); void seeBrain(id) } }
/** 模擬用家人的手機看；null 回到規劃者。 */
export const setAs = (id: string | null) => set({ as: id, role: id ? 'companion' : 'planner' })
export const keepHabit = (h: Habit) => set({ habits: [...state.habits.filter((x) => x.id !== h.id), h] })
export const dropHabit = (id: Habit['id']) => set({ habits: state.habits.filter((x) => x.id !== id) })
export const toggleHabit = (id: Habit['id']) => set({ habits: state.habits.map((x) => (x.id === id ? { ...x, on: !x.on } : x)) })
export const openShared = (shared: Shared | null) => set({ shared })
let sharedToken = ''
export function copy(x: Shared) { if (sharedToken) void cloud.shared(sharedToken, true).catch(() => {}); sharedToken = ''; const t = copyShared(x, ctx()); set({ trips: [...state.trips, t], current: t.id, role: 'planner', as: null, shared: null }); toast('複製好了，先選出發日') }

const local = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }
/** 現在幾點。試用時可以假裝已經出發。 */
export function clock(t?: Trip) { return t && state.clock?.trip === t.id ? { at: state.clock.at, pretend: true } : { at: local(), pretend: false } }
/** 假裝走到第幾天，時間停在下一件事前 18 分鐘。 */
export function setClock(t: Trip, day: number | null, lead = 18) {
  if (day === null) return set({ clock: null })
  const items = t.plan[day - 1]?.items ?? [], first = items.find((i) => !t.progress[i.id]) ?? items.at(-1)
  const [h, m] = (first?.time ?? '09:00').split(':').map(Number) as [number, number]
  const x = Math.max(0, h * 60 + m - lead)
  set({ clock: { trip: t.id, at: `${addDays(t.start, day - 1)}T${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` } })
}
/** 刪除只能由人在畫面上做，AI 沒有這個功能。 */
export async function deleteTrip(id: string) {
  try { await cloud.remove(id) } catch { return toast('現在連不上，還沒刪除') }
  dropDrafts(id)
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
  version: (id) => state.trips.find((t) => t.id === id)?.version ?? 0,
  ready: (open, ai) => { set({ cloud: open, ai }); if (state.current) { cloud.pull(state.current); void seeBrain(state.current) } },
  waiting: (waiting) => { if (waiting !== state.waiting) set({ waiting }) },
  refused: toast,
  merge(server, pending) {
    let t = upgrade(server)
    // 沒有新東西就不重畫，正在打的字才不會被蓋掉
    if (!pending.length && state.trips.find((x) => x.id === t.id)?.log.at(-1)?.id === t.log.at(-1)?.id && state.trips.find((x) => x.id === t.id)?.version === t.version) return
    for (const p of pending) { const c = { ...ctx(p.seed), ...actorOf(t) }; try { t = 'calls' in p ? confirm(t, { calls: p.calls, version: t.version, summaries: [], changes: [] }, { ...c, via: 'ai' }) : execute(t, p.name, p.input, c).trip } catch { /* 伺服器會再判斷一次 */ } }
    // 別人剛改了什麼，說一聲
    const old = state.trips.find((x) => x.id === t.id), me = actorOf(t).actor.id
    const news = old && t.log.length > old.log.length ? t.log.slice(-30).findLast((l) => l.who && l.who !== me && !old.log.some((o) => o.id === l.id)) : undefined
    set({ trips: state.trips.map((x) => (x.id === t.id ? t : x)) })
    if (news && t.id === state.current) toast(`${news.by}：${news.summary}`)
  },
  add(server) { if (!state.trips.some((x) => x.id === server.id)) set({ trips: [...state.trips, upgrade(server)] }) },
  gone(ids) { set({ trips: state.trips.filter((t) => !ids.includes(t.id)), ...(ids.includes(state.current ?? '') ? { current: null } : {}) }); toast(`${ids.length} 趟在別的地方刪掉或收回了`) },
})
function actorOf(t: Trip) { const as = cloud.who(t.id), m = as ? t.members.find((x) => x.id === as) : t.members[0]; return { actor: { id: m?.id ?? 'me', name: m?.name ?? '我', role: (as ? 'companion' : 'planner') as Role } } }

const sorry = (e: unknown) => toast(e instanceof cloud.Refused ? e.message : '現在連不上，等一下再試')
/** 存在伺服器的旅行才有真的連結。 */
export const isLinked = (t: Trip) => cloud.linked(t.id)
export const setLink = (link: State['link']) => set({ link })
export async function inviteLink(t: Trip, member: string) {
  const m = t.members.find((x) => x.id === member)
  try { set({ link: { url: await cloud.invite(t.id, member), text: `${m?.name}，「${t.name}」排好了，幫我看一下` } }) } catch (e) { sorry(e) }
}
export async function shareLink(t: Trip, cost: boolean) { try { set({ link: { url: await cloud.share(t.id, cost), text: `「${t.name}」的行程給你參考` } }) } catch (e) { sorry(e) } }
/** 給 AI 的鑰匙：做一把新的（舊的同時失效），或收回。失敗是 null。 */
export async function aiKey(on: boolean): Promise<string | null> { try { return await cloud.aiKey(on) } catch (e) { sorry(e); return null } }
/** 讓自己的另一台加進來的號碼；失敗是 null。 */
export async function pairCode(): Promise<string | null> { try { return await cloud.pairCode() } catch (e) { sorry(e); return null } }
export async function claim(code: string): Promise<boolean> { try { await cloud.claim(code); toast('接好了，兩台看到同一批'); return true } catch (e) { sorry(e); return false } }
export async function kickOthers() { try { await cloud.kickOthers(); toast('其他裝置和 Claude 都登出了') } catch (e) { sorry(e) } }
export const isMe = cloud.isMe
/** 從別人傳來的連結打開。 */
async function arrive() {
  const m = location.hash.match(/^#(?:join=([\w-]{1,64})\.([\w-]{20,100})|trip=([\w-]{20,100}))$/)
  if (!m) return
  history.replaceState(null, '', location.pathname + location.search)
  try {
    if (m[3]) { const x = await cloud.shared(m[3]) as Shared; sharedToken = m[3]; return openShared(x) }
    const t = await cloud.join(m[1]!, m[2]!)
    if (t) set({ trips: [...state.trips.filter((x) => x.id !== t.id), upgrade(t)], shared: null })
    openTrip(m[1]!)
  } catch (e) { sorry(e) }
}
void arrive()
addEventListener('hashchange', () => void arrive())
// 別人改了，這裡也要看得到；正在打字時先不動
const fresh = () => { if (state.current && !document.querySelector('dialog[open]') && document.visibilityState === 'visible' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) cloud.pull(state.current) }
document.addEventListener('visibilitychange', () => { fresh(); if (document.visibilityState === 'visible') void cloud.sync() })
setInterval(() => { if (!state.current && document.visibilityState === 'visible') void cloud.sync() }, 15_000)
setInterval(fresh, 5_000)
// 正在查的時候常看一下；平常只偶爾確認額度，連不上的也會自己恢復
let beat = 0
setInterval(() => { if (document.visibilityState === 'visible' && (state.brain?.running || ++beat % 12 === 0)) void seeBrain(state.current) }, 5_000)
