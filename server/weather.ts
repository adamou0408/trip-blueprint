import { hoursOf, WEATHER_BY, type Hour } from '../src/core/weather'
import { Http, json } from './index'

/**
 * 幫手機問挪威氣象局。照他們的規定：由伺服器代問、說明自己是誰、在 Expires 之前不重問、
 * 位置最多四位小數（這裡只給一位）。不存是誰問的。
 */
const URL_ = 'https://api.met.no/weatherapi/locationforecast/2.0/compact'
// 正式開放前要用 WEATHER_CONTACT 填上網站或聯絡方式，這是氣象局的要求
const agent = () => ['travel-weather/1.0', globalThis.process?.env.WEATHER_CONTACT].filter(Boolean).join(' ')
export interface Forecast { hours: Hour[]; /** 氣象局更新的時間 */ updated: string; /** 我們去問的時間 */ asked: string; by: string }
interface Kept { data: Forecast; until: number; modified: string }
const kept = new Map<string, Kept>(), asking = new Map<string, Promise<Kept>>()
/** 一分鐘最多往外問幾次，免得被人拿來狂問 */
const MAX = 60
let since = 0, count = 0
export const forget = () => { kept.clear(); asking.clear(); since = count = 0 }

async function ask(key: string, [lat, lon]: [number, number], get: typeof fetch): Promise<Kept> {
  const now = Date.now(), old = kept.get(key)
  if (now - since > 60_000) { since = now; count = 0 }
  if (++count > MAX) throw new Error('busy')
  const r = await get(`${URL_}?lat=${lat}&lon=${lon}`, { headers: { 'user-agent': agent(), ...(old?.modified ? { 'if-modified-since': old.modified } : {}) }, signal: AbortSignal.timeout(8000) })
  const until = Math.min(Math.max(Date.parse(r.headers.get('expires') ?? '') || 0, now + 10 * 60_000), now + 6 * 36e5), asked = new Date(now).toISOString()
  let next: Kept
  if (r.status === 304 && old) next = { ...old, until, data: { ...old.data, asked } }
  else {
    if (!r.ok) throw new Error(`weather ${r.status}`)
    const raw = await r.json() as { properties?: { meta?: { updated_at?: string } } }, hours = hoursOf(raw)
    if (!hours.length) throw new Error('weather empty')
    next = { data: { hours, updated: String(raw.properties?.meta?.updated_at ?? ''), asked, by: WEATHER_BY.name }, until, modified: r.headers.get('last-modified') ?? '' }
  }
  kept.delete(key); kept.set(key, next)
  if (kept.size > 500) kept.delete(kept.keys().next().value!)
  return next
}
export async function weather(url: URL, get: typeof fetch = fetch): Promise<Response> {
  const n = (k: string, max: number) => { const s = url.searchParams.get(k) ?? '', v = Number(s); if (!/^-?\d{1,3}(\.\d+)?$/.test(s) || Math.abs(v) > max) throw new Http(400, 'invalid', '位置不對'); return Math.round(v * 10) / 10 }
  const at: [number, number] = [n('lat', 90), n('lon', 180)], key = at.join()
  const old = kept.get(key)
  if (old && old.until > Date.now()) return json(old.data)
  try {
    let p = asking.get(key)
    if (!p) { p = ask(key, at, get).finally(() => asking.delete(key)); asking.set(key, p) }
    return json((await p).data)
  } catch (e) {
    console.error('weather', e instanceof Error ? e.name : 'error')
    // 問不到就說問不到；半天內問過的還能用，畫面會寫幾點查的
    if (old && Date.now() - Date.parse(old.data.asked) < 12 * 36e5) return json(old.data)
    throw new Http(502, 'weather', '現在查不到天氣')
  }
}

