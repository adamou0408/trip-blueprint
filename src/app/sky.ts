import { useEffect, useState } from 'preact/hooks'
import { AHEAD, daysOf, type Ask, type DaySky, type Hour } from '../core/weather'
import { addDays } from '../core/road'
import type { Trip } from '../core/types'
import { query } from './store'

/** wait 正在查；ok 查到了；far 還太早，沒有預報；lost 不知道在哪個城市；past 已經過了；off 連不到 */
export interface SkyNow { state: 'wait' | 'ok' | 'far' | 'lost' | 'past' | 'off'; days: DaySky[]; today: DaySky | null; /** 幾點查的 */ asked: string; ask: Ask | null }
interface Got { hours: Hour[]; asked: string }
const KEY = 'trip-blueprint:sky', HOUR = 36e5
// 上次查到的留著，路上沒網路也看得到，旁邊會寫幾點查的
const box: Record<string, Got> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} } })()
const tried = new Map<string, number>(), going = new Map<string, Promise<void>>()
const today = (zone: string) => new Date().toLocaleDateString('en-CA', { timeZone: zone })

function load(key: string, [lat, lon]: [number, number]): Promise<void> {
  let p = going.get(key)
  if (!p) {
    tried.set(key, Date.now())
    p = fetch(`/api/weather?lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(12_000) }).then(async (r) => {
      const d = r.ok ? await r.json() : null
      if (!Array.isArray(d?.hours)) return
      box[key] = { hours: d.hours, asked: d.asked }
      for (const k of Object.keys(box)) if (Date.now() - Date.parse(box[k]!.asked) > 24 * HOUR) delete box[k]
      try { localStorage.setItem(KEY, JSON.stringify(box)) } catch { /* 存不下就只留這次 */ }
    }).catch(() => {}).finally(() => going.delete(key))
    going.set(key, p)
  }
  return p
}
/** 某一天的天氣。日期還沒到預報範圍就不去問。 */
export function useSky(trip: Trip, day: number): SkyNow {
  const [, tick] = useState(0)
  const ask = day > 0 ? query<Ask | null>(trip, 'trip.weather', { day }) : null
  const key = ask?.at.join() ?? '', now = ask ? today(ask.zone) : ''
  const state = !ask || ask.date > addDays(now, AHEAD) ? 'far' : ask.date < now ? 'past' : ask.lost ? 'lost' : null
  useEffect(() => {
    if (state || !ask) return
    let live = true
    const go = () => { if (document.visibilityState !== 'visible' || Date.now() - (tried.get(key) ?? 0) < 5 * 60_000 || Date.now() - Date.parse(box[key]?.asked ?? '') < HOUR) return; void load(key, ask.at).then(() => live && tick((n) => n + 1)); tick((n) => n + 1) }
    go(); void going.get(key)?.then(() => live && tick((n) => n + 1))
    const t = setInterval(go, 60_000); document.addEventListener('visibilitychange', go); addEventListener('online', go)
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', go); removeEventListener('online', go) }
  }, [key, state])
  const none = { days: [], today: null, asked: '', ask }
  if (state || !ask) return { state: state ?? 'far', ...none }
  const got = box[key]
  if (!got || Date.now() - Date.parse(got.asked) > 24 * HOUR) return { state: going.has(key) || !tried.has(key) ? 'wait' : 'off', ...none }
  const days = daysOf(got.hours, ask.zone), d = days.find((x) => x.date === ask.date) ?? null
  return { state: d ? 'ok' : 'far', days, today: d, asked: got.asked, ask }
}
