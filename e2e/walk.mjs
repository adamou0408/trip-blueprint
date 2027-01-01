// 用手機尺寸，從空白開始把一趟台灣和一趟國外走到出門前確認。
import { createRequire } from 'node:module'
import { preview } from 'vite'
const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
const server = await preview({ preview: { port: 4179 } })
const browser = await chromium.launch()
const errors = []
let taps = 0
try {
  for (const [place, days] of [['台灣', 3], ['日本', 6]]) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW', hasTouch: true })).newPage()
    page.setDefaultTimeout(5000)
    // 假的語音服務，只測按鈕和填字
    await page.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: '看夕陽' }]] }); this.onend?.() }, 50) } stop() {} } })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    taps = 0
    const tap = async (l) => { taps++; await l.click() }
    const btn = (name, exact = true) => page.getByRole('button', { name, exact })
    const shot = (n) => shots && page.screenshot({ path: `${shots}/${place}-${n}.png`, fullPage: true })
    const noOverflow = async (at) => { const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 390) errors.push(`${place}${at}左右超出：${w}`) }
    const gate = async () => { const c = page.getByRole('checkbox', { checked: false }); while (await c.count()) await tap(c.first()) }
    const done = async (at) => { await gate(); await noOverflow(at); await shot(at); await tap(btn('確認這一站')) }

    await page.goto('http://localhost:4179/')
    await shot('0首頁')
    await tap(btn('開始一趟旅行'))
    // 台灣那趟用 AI 開場，日本那趟全部用點的；兩種都要走得完
    if (place === '台灣') {
      await page.getByLabel('跟 AI 說').fill('三天，兩個大人、一個長輩、一個小孩'); await tap(btn('送出')); await tap(btn('對，放進去')); await page.getByText('已放進行程').waitFor()
      await page.getByLabel('跟 AI 說').fill('現在狀況如何'); await tap(btn('送出')); await page.getByText('下一步是「挑國家」').waitFor(); await shot('0對話')
    }
    // 許願：用說的、貼連結、放截圖
    const box = page.getByLabel('許願或參考')
    await tap(btn('用說的許願')); await tap(btn('用說的許願'))
    await page.waitForFunction(() => document.querySelector('.wishbox textarea').value === '看夕陽')
    await tap(btn('一定要')); await tap(btn('放進清單'))
    await box.fill('朋友的行程 https://example.com/trip'); await tap(btn('放進清單'))
    await page.locator('.wishbox input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await page.screenshot() })
    await tap(page.locator('.hope summary', { hasText: '截圖' })); await page.locator('.hope img').first().waitFor(); await noOverflow('許願'); await shot('0許願')
    await tap(page.locator('.big'))
    if (place === '日本') { await tap(btn('長輩多一位')); await tap(btn('小孩多一位')); await page.getByLabel('幾天').fill(String(days)); taps++ }
    await tap(btn(place === '台灣' ? '海邊' : '城市美食'))
    if (!(await btn(`留下${place}`).count())) await tap(btn(/看全部/, false))
    await tap(btn(`留下${place}`))
    for (let i = 0; i < 4; i++) { await tap(page.locator('.people button').nth(i)); await tap(page.locator('.choose').locator('xpath=preceding-sibling::div[1]').getByRole('button').first()) }
    await tap(btn(`就去${place}`))
    await done('1挑國家')
    await tap(btn('走不久'))
    await done('2需求')
    await page.getByLabel('出發日', { exact: true }).fill('2027-04-02'); taps++
    if (place === '日本') { await page.getByRole('combobox').selectOption('japan'); taps++ }
    await page.getByRole('spinbutton').fill('200000'); await page.getByRole('spinbutton').blur(); taps++
    await done('3路線')
    for (const [k, v] of [['交通', '8000'], ['住宿', '12000']]) { await page.getByLabel(`${k}金額`).fill(v); await tap(page.locator('.costrow', { hasText: k }).getByRole('button', { name: '已訂' })) }
    await done('4交通')
    for (const s of ['夕陽海灘', '室內市集']) { await page.getByRole('textbox', { name: '加景點' }).fill(s); await tap(btn('加景點')) }
    await tap(btn('室內市集下雨也能去'))
    await done('5景點')
    await tap(btn(/先幫我排/, false))
    await tap(page.locator('.line summary').first())
    await shot('6還沒排'); await tap(btn('看夕陽'))
    await done('6每日')
    // 每天的準備收在折疊裡，一天一天打開
    for (const d of await page.locator('.prep').all()) { if (!(await d.getAttribute('open').then((x) => x !== null))) await tap(d.locator('summary')); await gate() }
    await done('7出門前')
    await page.getByText('可以出門了').waitFor()
    await shot('8完成')

    // 改前面，後面要提醒；復原後回到可以出門
    await tap(page.locator('.map button').nth(2))
    await page.getByLabel('出發日', { exact: true }).fill('2027-05-01')
    await tap(btn('返回')); await page.locator('.map .recheck').first().waitFor(); await shot('9重新確認')
    await tap(btn('改過什麼')); await tap(btn('復原上一步')); await shot('10紀錄'); await tap(btn('關閉'))
    await page.getByText('可以出門了').waitFor()
    // 重新打開資料還在；家人看不到修改按鈕
    await page.reload(); await page.getByText('可以出門了').waitFor()
    await tap(btn('家人')); if (await btn('刪除').count()) errors.push('家人看得到刪除')
    await tap(page.locator('.map button').nth(5)); if (await page.getByRole('button', { name: '拿掉這天' }).count()) errors.push('家人看得到拿掉這天')
    console.log(`${place}：走完，共點 ${taps} 下`)
    await page.close()
  }
} catch (e) { errors.push(String(e).slice(0, 900)) } finally { await browser.close(); await server.close() }
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
