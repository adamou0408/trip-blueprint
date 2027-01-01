// 接上伺服器走一段：存得住、斷網補送、另一台手機改過會更新、刪得掉。
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname } from 'node:path'
import { createServer as vite } from 'vite'
const { chromium } = createRequire(import.meta.url)('playwright')
const v = await vite({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const [{ handle }, { memory }] = [await v.ssrLoadModule('/server/index.ts'), await v.ssrLoadModule('/test/db.ts')]
const m = await memory()
// 假的 Claude：只回固定的答案，不連外
let heard = 0
const say = (stop_reason, content) => ({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', container: null, stop_reason, content, usage: { input_tokens: 100, output_tokens: 10, iterations: null, server_tool_use: null } })
const use = (name, input) => say('tool_use', [{ type: 'tool_use', id: 't', name, input }])
const AI = { send: async (p) => { heard++; if (p.tools.some((t) => t.name === 'suggest')) return use('suggest', { say: '改成七天，對嗎？', calls: [{ name: 'trip.setBasics', input: { days: 7 } }] }); await new Promise((r) => setTimeout(r, 800)); return p.messages.length > 1 || !p.messages[0].content.includes('"id":"spots"') ? say('end_turn', []) : use('submit_drafts', { drafts: [{ field: 'spots', title: '景點', why: '假的 Claude 查過，沒找到', options: [] }] }) } }
const env = { DB: m.db, TEST_CODE: '測試', AI }
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const web = createServer(async (q, s) => {
  if (!q.url.startsWith('/api/')) { const f = q.url === '/' ? '/index.html' : q.url; try { s.setHeader('content-type', TYPE[extname(f)] ?? 'text/plain'); return s.end(readFileSync(`dist${f}`)) } catch { s.statusCode = 404; return s.end() } }
  const b = []; for await (const c of q) b.push(c)
  const r = await handle(new Request(`http://x${q.url}`, { method: q.method, headers: q.headers, body: b.length ? Buffer.concat(b) : undefined }), env)
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text())
}).listen(+(process.env.E2E_PORT ?? 4182))
const browser = await chromium.launch()
const fail = (m) => { throw new Error(m) }
const row = async () => { const [r] = await m.sql('SELECT data, version FROM trips'); return r && { ...JSON.parse(r.data), version: r.version } }
const until = async (f, m) => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 50)) } fail(m) }
let bad = 0
const { SHOTS } = process.env
try {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW' })
  const page = await c.newPage(); page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => { console.error(e.message); bad = 1 })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const wish = async (t) => { await page.getByLabel('許願或參考').fill(t); await btn('放進清單').click() }
  await page.goto(`http://localhost:${process.env.E2E_PORT ?? 4182}/`)
  await page.getByText('有測試通行碼').click(); await page.getByLabel('測試通行碼').fill('錯的'); await btn('開始一趟旅行').click()
  await page.getByText('測試中，還沒開放').waitFor(); if (await row()) fail('通行碼錯了還能建立')
  await page.getByLabel('測試通行碼').fill('測試'); await btn('開始一趟旅行').click()
  await page.locator('.fold > summary', { hasText: '許願清單' }).click()
  await wish('看海'); await wish('看山')
  await until(async () => (await row())?.hopes.length === 2, '沒有存到伺服器')
  // 剛加的東西馬上再改，編號要對得上
  await wish('吃冰'); await page.locator('.hope summary', { hasText: '吃冰' }).click(); await page.locator('.hope[open]').getByRole('button', { name: '一定要' }).click()
  await until(async () => (await row()).hopes.find((h) => h.text === '吃冰')?.level === 'must', '連續修改沒有對上')
  await page.getByText('真的 Claude').waitFor(); await page.getByLabel('跟 AI 說').fill('改成七天'); await btn('送出').click(); await btn('對，放進去').click()
  await until(async () => (await row()).days === 7, 'AI 的提案沒有存到伺服器'); if (!heard) fail('沒有問到伺服器上的 Claude')
  // 請 Claude 上網查：在伺服器上跑，查好自己出現；額度用完就說清楚，改用模擬的
  await page.getByLabel('跟 AI 說').fill('就去花蓮'); AI.send = ((old) => async (p) => p.tools.some((t) => t.name === 'suggest') ? use('suggest', { say: '去花蓮，對嗎？', calls: [{ name: 'place.choose', input: { place: 'taiwan', reason: '想去' } }] }) : old(p))(AI.send)
  await btn('送出').click(); await btn('對，放進去').click(); await page.getByRole('button', { name: /Claude 上網查/ }).click(); await page.getByText('Claude 正在上網查').waitFor(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/Claude在查.png` })
  await until(async () => (await row()).drafts.some((d) => d.field === 'spots'), 'Claude 查的沒有放進草稿')
  await m.sql("UPDATE ai_usage SET micros = 200000000 WHERE id = (SELECT id FROM ai_usage LIMIT 1)"); await page.reload(); await page.getByText('這個月的 Claude 額度用完了').waitFor(); if (SHOTS) { await page.getByText('這個月的 Claude 額度用完了').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/額度用完.png` }) }
  await page.locator('.fold > summary', { hasText: '許願清單' }).click()
  // 斷網照樣能改，連上後補送，只送一次
  await c.setOffline(true); await wish('看雪'); await page.getByText('個修改還沒傳上去').waitFor()
  await c.setOffline(false); await until(async () => (await row()).hopes.length === 4, '連上後沒有補送')
  await page.getByText('個修改還沒傳上去').waitFor({ state: 'detached' })
  // 家人用自己的手機打開連結、回覆，規劃者看得到；收回就打不開
  const tab = (t) => page.locator('.tabs button', { hasText: t }).click()
  const phone = async (url) => { const k = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW' }), p = await k.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => { console.error(e.message); bad = 1 }); await p.goto(url); return p }
  const link = async () => { const u = await page.getByLabel('連結', { exact: true }).inputValue(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/連結.png` }); await btn('關閉').click(); return u }
  await tab('大家'); await btn('邀請一起編').first().click(); const mine = await link()
  const fam = await phone(mine); await fam.getByText('想做什麼？').waitFor()
  if (fam.url().includes('#')) fail('連結裡的鑰匙留在網址列'); if (await fam.getByText('模擬），關掉').count() || await fam.locator('.tabs').count()) fail('家人看到規劃者的畫面')
  await fam.getByRole('textbox', { name: '許願' }).fill('想騎馬'); await fam.getByRole('button', { name: '許願', exact: true }).click()
  await until(async () => (await row()).hopes.some((h) => h.text === '想騎馬' && h.by === '大人 2'), '家人的願望沒有存到')
  // 兩支手機一起編：家人改的，規劃者不用重新整理就看得到是誰改的
  await fam.getByRole('button', { name: '一起編這趟' }).click(); await fam.getByLabel('旅行名稱').fill('全家出發'); await fam.getByLabel('旅行名稱').blur()
  await page.waitForFunction(() => document.querySelector('.title')?.value === '全家出發' || document.querySelector('.top b')?.textContent === '全家出發', null, { timeout: 9000 })
  await page.reload(); await tab('大家'); if (SHOTS) { await fam.screenshot({ path: `${SHOTS}/家人真連結.png` }); await page.screenshot({ path: `${SHOTS}/家人頁.png` }) }
  await btn('收回').click(); await until(async () => !Object.keys((await row()).invited).length, '沒有收回')
  const late = await phone(mine); await late.getByText('找不到這趟旅行').waitFor()
  // 分享：別人打開、複製成自己的；分享的人看得到次數
  await page.evaluate(() => 0); await tab('規劃')
  const base = await row(); const plan = [{ id: 'd1', kind: 'main', title: '看海', note: '', cost: {}, items: [] }]
  await m.sql('UPDATE trips SET data = $1', [JSON.stringify({ ...base, version: undefined, plan, stops: [{ id: 's', place: 'taiwan', name: '花蓮', nights: 6 }] })])
  // 在重新打開的那一刻才改，不會被還開著的頁面蓋回去
  await page.addInitScript(() => { const k = 'trip-blueprint:v1', d = JSON.parse(localStorage.getItem(k)); d.trips[0].version = 0; localStorage.setItem(k, JSON.stringify(d)) })
  await page.reload(); await tab('分享'); await btn('傳連結給別人').click(); const pub = await link()
  const other = await phone(pub); await other.locator('.tour ol').getByText('花蓮', { exact: true }).waitFor(); await other.getByRole('button', { name: '用這個當我的行程' }).click(); await other.getByText('參考「').waitFor()
  await page.reload(); await tab('分享'); await page.getByText('個人拿去用了').waitFor(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/分享頁真.png` })
  await btn('全部收回').click(); await page.getByText('都打不開了').waitFor()
  const gone = await phone(pub); await gone.getByText('這個分享已經收回').waitFor()
  await tab('規劃')
  // 電腦輸入手機給的號碼，看到同一批；那邊改的這邊看得到；登出別台後就進不去
  await btn('返回').click(); await page.locator('.fold > summary', { hasText: '手機和電腦看同一批' }).click(); await btn('這台有旅行，給我號碼').click(); const code = await page.getByLabel('號碼', { exact: true }).innerText(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/號碼.png` })
  const pc = await phone(`http://localhost:${process.env.E2E_PORT ?? 4182}/`); await pc.locator('.fold > summary', { hasText: '手機和電腦看同一批' }).click(); await pc.getByLabel('另一台的號碼').fill(code); await pc.getByRole('button', { name: '接上另一台' }).click()
  await pc.locator('.tile button').first().click(); await pc.getByLabel('旅行名稱').fill('電腦上改的'); await pc.getByLabel('旅行名稱').blur(); await until(async () => (await row()).name === '電腦上改的', '電腦改的沒有存到')
  await pc.locator('.fold > summary', { hasText: '接上我電腦的 Claude' }).click(); await pc.getByRole('button', { name: '做一把鑰匙' }).click(); await pc.getByLabel('連接指令').waitFor(); if (SHOTS) await pc.screenshot({ path: `${SHOTS}/電腦.png` })
  await page.reload(); await page.locator('.fold > summary', { hasText: '手機和電腦看同一批' }).click(); await btn('手機掉了，登出其他裝置').click(); await btn('真的登出其他裝置和 Claude').click(); await page.getByText('都登出了').waitFor()
  await pc.reload(); await pc.getByText('這台已經登出').waitFor(); await page.locator('.tile button').first().click()
  // 先等這台追上電腦改的，不然晚到的回應會蓋掉下面故意改舊的版本
  await page.waitForFunction(() => document.querySelector('.title')?.value === '電腦上改的')
  // 別處改過，重新打開會更新
  const t = await row(); await m.sql('UPDATE trips SET data = $1', [JSON.stringify({ ...t, version: undefined, name: '別處改的名字' })])
  await page.evaluate(() => { const k = 'trip-blueprint:v1', d = JSON.parse(localStorage.getItem(k)); d.trips[0].version = 0; localStorage.setItem(k, JSON.stringify(d)) })
  await page.reload(); await page.waitForFunction(() => document.querySelector('.title')?.value === '別處改的名字')
  await page.locator('.fold > summary', { hasText: '更多' }).click(); await btn('刪除').click(); await btn('真的刪除').click(); await until(async () => !await row(), '沒有從伺服器刪掉')
  console.log('伺服器版：存檔、斷網補送、家人連結、分享連結、兩台同一批、更新、刪除都通過')
} catch (e) { console.error(String(e).slice(0, 900)); bad = 1 } finally { await browser.close(); web.close(); await v.close() }
process.exit(bad)
