// 旅途中：假的氣象局說下午會下雨 → 看改法 → 點一下改好 → 復原；累了；查不到天氣就明說。
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname } from 'node:path'
import { createServer as vite } from 'vite'
const { chromium } = createRequire(import.meta.url)('playwright')
const v = await vite({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const [{ weather, forget }, { createTrip, execute }] = [await v.ssrLoadModule('/server/weather.ts'), await v.ssrLoadModule('/src/core/actions.ts')]
// 今天台北 08:40 出發，台北時間 14 到 17 點下雨；明天晴
const today = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10), zero = Date.parse(`${today}T00:00:00+08:00`)
let up = true, asked = 0
const met = async () => { asked++; if (!up) throw new Error('down'); return Response.json({ properties: { timeseries: Array.from({ length: 72 }, (_, h) => ({ time: new Date(zero + h * 36e5).toISOString(), data: { instant: { details: { air_temperature: 18 + (h % 24) / 3 } }, next_1_hours: { summary: { symbol_code: h >= 14 && h < 17 ? 'rain' : 'clearsky_day' }, details: { precipitation_amount: h >= 14 && h < 17 ? 2 : 0 } } } })) } }) }
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const web = createServer(async (q, s) => {
  if (q.url.startsWith('/api/weather')) { const r = await weather(new URL(q.url, 'http://x'), met).catch((e) => Response.json({}, { status: e.status ?? 500 })); s.writeHead(r.status, { 'content-type': 'application/json' }); return s.end(await r.text()) }
  const f = q.url === '/' ? '/index.html' : q.url
  try { const b = readFileSync(`dist${f}`); s.setHeader('content-type', TYPE[extname(f)] ?? 'text/plain'); s.end(b) } catch { s.writeHead(404); s.end('{}') }
}).listen(4183)
let n = 0
const P = { actor: { id: 'me', name: '我', role: 'planner' }, via: 'screen', now: () => new Date().toISOString(), newId: () => `e${++n}` }
let t = createTrip({ name: '雨天測試' }, P)
const run = (name, input) => { t = execute(t, name, input, P).trip }
run('place.choose', { place: 'taiwan' }); run('trip.setBasics', { days: 3 }); run('trip.setStart', { start: today })
run('spot.add', { name: '海灘' }); run('spot.add', { name: '室內市集', rain: true }); run('spot.add', { name: '美術館', rain: true })
const d = (title, items) => ({ kind: 'main', title, items })
run('plan.fill', { days: [d('海灘', [{ time: '09:00', title: '老街早餐' }, { time: '14:30', title: '海灘', onDay: ['泳衣', '毛巾'] }, { time: '18:00', title: '晚餐' }]), d('美術館', [{ time: '10:00', title: '美術館' }]), d('回家', [{ time: '10:00', title: '搭車回家' }])] })
const browser = await chromium.launch(), { SHOTS } = process.env
let bad = 0
const fail = (m) => { throw new Error(m) }
try {
  const open = async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW', timezoneId: 'Asia/Taipei', ...(SHOTS ? { deviceScaleFactor: 2 } : {}) }), p = await c.newPage(); p.setDefaultTimeout(5000)
    p.on('pageerror', (e) => { console.error(e.message); bad = 1 })
    await p.clock.setFixedTime(new Date(zero + 8 * 36e5 + 40 * 6e4))
    await p.addInitScript((x) => { if (!localStorage.getItem('trip-blueprint:v1')) localStorage.setItem('trip-blueprint:v1', x) }, JSON.stringify({ trips: [t], current: t.id, habits: [] }))
    await p.goto('http://localhost:4183/'); await p.locator('.tabs button', { hasText: '旅途' }).click()
    return p
  }
  const page = await open(), btn = (name, exact = true) => page.getByRole('button', { name, exact })
  const shot = (name) => SHOTS && page.screenshot({ path: `${SHOTS}/旅途-${name}.png`, fullPage: true })
  const wide = async (at) => { const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 390) fail(`${at}左右超出：${w}`) }
  await page.getByText('大約 14:00 起會下雨').waitFor(); await page.getByText('台北，').waitFor(); await wide('天氣'); await shot('1會下雨')
  await btn('大約 14:00 起會下雨', false).click(); await page.getByText('改成室內市集').waitFor(); await page.locator('.bestmore > summary').click(); await btn('和第 2 天對調', false).waitFor(); await wide('改法'); await shot('2怎麼改')
  await btn('就這個').click(); await page.getByText('改好了').waitFor(); await page.getByText('等一下 14:30 室內市集').waitFor(); await wide('改好'); await shot('3改好了')
  await page.locator('.just').getByRole('button', { name: '復原' }).click(); await page.getByText('等一下 14:30 海灘').waitFor()
  await btn('有人累了').click(); await page.getByText('先休息一小時').waitFor(); await shot('4累了'); await btn('就這個').click(); await page.locator('.nextup h2', { hasText: '休息' }).waitFor()
  if (asked !== 1) fail(`氣象局被問了 ${asked} 次`)
  // 沒網路、氣象局壞掉：明說，按鈕照樣能用
  up = false; forget()
  const off = await open(); await off.getByText('現在查不到天氣').waitFor(); await off.getByRole('button', { name: '下雨了', exact: true }).click(); await off.getByText('改成室內市集').waitFor(); if (SHOTS) await off.screenshot({ path: `${SHOTS}/旅途-5查不到.png` })
  console.log('旅途中：天氣、下雨改法、復原、累了、查不到都通過')
} catch (e) { console.error(String(e).slice(0, 900)); bad = 1 } finally { await browser.close(); web.close(); await v.close() }
process.exit(bad)
