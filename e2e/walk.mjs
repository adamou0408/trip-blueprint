// 用手機尺寸，從空白開始把一趟台灣和一趟國外走到出門前確認。
import { createRequire } from 'node:module'
import { preview } from 'vite'
const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS
// ONLY=台灣 或 ONLY=日本 只走一趟，兩趟可以同時跑
const only = process.env.ONLY, port = only === '日本' ? 4180 : 4179
const server = await preview({ preview: { port } })
const browser = await chromium.launch()
const errors = []
let taps = 0
try {
  for (const [place, days] of [['台灣', 3], ['日本', 6]].filter(([p]) => !only || p === only)) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW', hasTouch: true, isMobile: true })).newPage()
    page.setDefaultTimeout(5000)
    // 假的語音服務，只測按鈕和填字
    await page.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: '一定要看夕陽' }]] }); this.onend?.() }, 50) } stop() {} } })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    taps = 0
    const tap = async (l) => { taps++; await l.click() }
    const btn = (name, exact = true) => page.getByRole('button', { name, exact })
    const shot = (n) => shots && page.screenshot({ path: `${shots}/${place}-${n}.png`, fullPage: true })
    const noOverflow = async (at) => { const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 390) errors.push(`${place}${at}左右超出：${w}`) }
    // 規劃途中不該有要打勾的東西；出門前才勾
    const gate = async (at) => { const c = page.locator('.card:not(.fold) [role=checkbox][aria-checked=false]'); if (at !== '7出門前' && await c.count()) errors.push(`${at}還在規劃就要打勾`); while (await c.count()) await tap(c.first()) }
    const fold = (t) => tap(page.locator('.fold > summary', { hasText: t }))
    // 每一步先看到 AI 填好的，採用就好
    const take = async () => { const b = page.locator('.desk button.primary.big'); await page.waitForTimeout(150); if (await b.count()) await tap(b.first()) }
    const done = async (at) => { await take(); await gate(at); await noOverflow(at); await shot(at); await tap(btn('這一步好了').or(btn('好了，下一步')).or(btn('好了，回首頁')).first()) }

    await page.goto(`http://localhost:${port}/`)
    await shot('0首頁')
    // 看範例、看節慶、開了又離開，都不會留在我的旅行
    const mine = page.getByRole('heading', { name: '我的旅行' })
    await page.locator('.ref').nth(1).click(); await btn('只是看看').waitFor(); await noOverflow('範例'); await shot('0範例'); await btn('只是看看').click()
    await page.locator('.fest button', { hasText: '京都櫻花' }).click(); await page.getByText('日本・京都').waitFor(); await noOverflow('節慶'); await shot('0節慶'); await btn('只是看看').click()
    await btn('開始一趟旅行').click(); await btn('返回').click(); await btn('開始一趟旅行').waitFor(); if (await mine.count()) errors.push('只是看看也被存下來')
    await tap(btn('開始一趟旅行'))
    // 台灣那趟用 AI 開場，日本那趟全部用點的；兩種都要走得完
    if (place === '台灣') {
      await page.getByLabel('跟 AI 說').fill('三天，兩個大人、一個長輩、一個小孩'); await tap(btn('送出')); await tap(btn('對，放進去')); await page.getByText('已放進行程').waitFor()
      await page.getByLabel('跟 AI 說').fill('現在狀況如何'); await tap(btn('送出')); await page.getByText('完成 0 步，共 6 步').waitFor(); await shot('0對話')
      await page.locator('.askone').getByText('想去哪裡').waitFor()
    }
    // 許願：用說的、貼連結、放截圖
    await fold('許願清單')
    const box = page.getByLabel('許願或參考')
    await tap(btn('用說的許願')); await tap(btn('用說的許願'))
    await page.waitForFunction(() => document.querySelector('.wishbox textarea').value === '一定要看夕陽')
    await tap(btn('放進清單')); await page.locator('.hope.must', { hasText: '看夕陽' }).waitFor()
    await box.fill('朋友的行程 https://example.com/trip'); await tap(btn('放進清單'))
    await page.locator('.wishbox input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await page.screenshot() })
    await page.getByText('示範：名字是借來的').waitFor(); await noOverflow('截圖整理'); await shot('0截圖'); await tap(btn('不用整理「一張截圖」'))
    // 貼別人的行程：整理成草稿，點掉一個、改一個重要程度，一次採用
    if (place === '日本') {
      await box.fill('Day 1\n09:30 搭火車去海邊\n11:00 燈塔老街\n12:00 市場吃海鮮\n第二天：貝殼沙灘→風車步道\n晚上 入住海景旅館'); await tap(btn('放進清單'))
      await page.getByText('找到 4 個').waitFor(); await tap(btn('燈塔老街：想要，點一下換')); await tap(page.getByRole('checkbox', { name: '風車步道' })); await noOverflow('整理'); await shot('0整理')
      await tap(btn('放進清單 3 個')); await page.locator('.hope.must', { hasText: '燈塔老街' }).waitFor(); if (await page.locator('.hope', { hasText: '風車步道' }).locator('summary').filter({ hasText: /^風車/ }).count()) errors.push('點掉的還是放進去')
      await tap(page.locator('.hope.must summary', { hasText: '燈塔老街' })); await tap(page.locator('.hope[open]').getByRole('button', { name: '參考' }))
    }
    await tap(page.locator('.hope summary', { hasText: '截圖' })); await page.locator('.hope img').first().waitFor(); await noOverflow('許願'); await shot('0許願')
    await tap(page.locator('.big').first())
    if (place === '日本') { await tap(btn('長輩多一位')); await tap(btn('小孩多一位')); await page.getByLabel('幾天').fill(String(days)); taps++ }
    await tap(btn(place === '台灣' ? '海邊' : '美食小吃')); if (place === '日本') await tap(btn('溫泉放鬆'))
    const see = async (p) => { if (!await page.locator('.mypick[open]').count()) await tap(page.locator('.mypick > summary')); await tap(btn(`看${p}`)) }, keep = (p) => tap(btn(`留著比${p}`))
    if (place === '台灣') { await shot('1挑國家'); await noOverflow('挑國家'); await page.getByText('推薦你們去').waitFor(); await tap(btn(`就去${place}`)) }
    else {
      // 滑雪沒有泰國，也要看月份
      await tap(btn('溫泉放鬆')); await tap(btn('美食小吃')); await tap(btn('看雪滑雪')); await page.getByText('要看月份').waitFor()
      if (!(await page.locator('.unfit').locator('[aria-label=看泰國]').count())) errors.push('選滑雪，泰國還在')
      await tap(btn('7 月')); await shot('1篩選'); await tap(btn('7 月')); await tap(btn('看雪滑雪')); await tap(btn('美食小吃')); await tap(btn('溫泉放鬆'))
      await see(place); await keep(place); await see('韓國'); await keep('韓國'); await noOverflow('挑國家'); await shot('1挑國家')
      await tap(btn('比一比（2 個）')); await page.locator('.when button').nth(1).click(); await page.locator('.versus td button', { hasText: '度' }).first().click(); await page.locator('.why a').waitFor(); if (await page.locator('.versus').evaluate((e) => e.scrollWidth > e.clientWidth)) errors.push('比一比太寬'); await page.locator('.when button').nth(1).click(); await tap(btn('問問家人')); await tap(page.locator('.ask .people button').first()); await tap(btn(`投${place}`)); await page.screenshot({ path: `${shots || '/tmp'}/${place}-1比一比.png` })
      await tap(page.locator('.compare').getByRole('button', { name: `就去${place}` }))
    }
    await page.getByLabel('出發日', { exact: true }).fill('2027-04-02'); taps++
    if (place === '日本') {
      const add = async (x) => { await page.getByRole('textbox', { name: '加一站' }).fill(x); await tap(btn('加一站')) }
      await add('火星城'); await btn('其他國家').waitFor(); await tap(btn('先不加')); await add('京都'); await add('溫哥華'); await page.getByText('是哪一個').waitFor(); await tap(btn('先不加')); await add('大阪')
      if (await page.locator('.routecard li').count() !== 2) errors.push('路線不是兩站')
    }
    await page.getByRole('spinbutton').fill('200000'); await page.getByRole('spinbutton').blur(); taps++
    // 怎麼省：五種都看過只推薦一個，採用後一步復原；不算進點幾下
    const save = page.locator('.savings'); await save.locator('.bestmore > summary').click(); if (await save.locator('.bestrest > li').count() !== 4) errors.push('省錢沒有看過五種')
    await noOverflow('省錢'); if (shots) await save.screenshot({ path: `${shots}/${place}-2省錢.png` })
    await save.getByRole('button', { name: /^最值得先做就用/ }).click(); await save.locator('.savedlist li').waitFor(); if (shots) await save.screenshot({ path: `${shots}/${place}-2省錢採用.png` })
    await btn('復原').click(); await save.locator('.savedlist').waitFor({ state: 'detached' })
    await noOverflow('路線'); await shot('2路線'); await tap(btn('下一步'))
    await page.getByText('每個人需要什麼').waitFor()
    await shot('2需求前')
    await tap(page.locator('.needs .who').first()); await tap(btn('大人 1走不久'))
    await done('3需求')
    // 一段一段：AI 找選項、選一個、去訂、貼確認信
    // 不跨國的直接推薦一種走法；跨國的 AI 先找班次。都只看到一個，其他收著
    const one = page.locator('.slots .bestone'), all = page.locator('.slots').getByRole('button', { name: /段都照推薦/ })
    await all.waitFor(); if (await one.count()) errors.push(`${place}交通還沒點開就攤開`); if (await btn('這一步好了').count()) errors.push(`${place}交通一段都沒選就能說好了`)
    await noOverflow('一次照推薦'); await shot('4選項'); await page.locator('.slots .head').first().click(); await one.waitFor(); await one.locator('.bestmore > summary').click(); await noOverflow('其他選項'); await shot('4其他選項'); await page.locator('.slots .head').first().click()
    const before = await page.locator('.cost.big b').innerText(); await tap(all); await btn('這一步好了').waitFor(); if (await page.locator('.cost.big b').innerText() !== before) errors.push('示範的價格算進花費')
    await tap(page.locator('.slots .head').first()); await page.locator('a', { hasText: '去訂' }).waitFor(); await shot('4去訂'); await tap(btn('訂好了，記下來'))
    await page.getByLabel('貼上確認信').fill('訂單編號 8823910457\n總金額 TWD 9,800\n2027年3月25日 前可免費取消'); taps++; await noOverflow('確認信'); await shot('4確認信')
    await tap(btn('存起來')); await page.getByText('訂好 1/').waitFor(); await page.getByText('免費取消', { exact: false }).first().waitFor()
    if (await page.evaluate(() => JSON.stringify(localStorage).includes('8823910457'))) errors.push('訂單編號被存下來')
    // 到了當地：每一站都先推薦好，一個按鈕照用，重新整理還在
    const around = page.locator('.around'); await tap(around.getByRole('button', { name: /都照推薦|就這個/ })); await around.getByText('選好了').waitFor(); await noOverflow('當地移動'); await shot('4當地移動')
    await fold('直接填總額')
    for (const [k, v] of [['交通', '8000'], ['住宿', '12000']]) { await page.getByLabel(`${k}金額`).fill(v); await tap(page.locator('.costrow', { hasText: k }).getByRole('button', { name: '已訂' })) }
    await done('4交通')
    for (const s of ['夕陽海灘', '室內市集']) { await page.getByRole('textbox', { name: '加景點' }).fill(s); await tap(btn('加景點')) }
    await tap(btn('室內市集下雨也能去'))
    await done('5景點')
    await page.locator('.desk button.primary.big').waitFor(); await shot('6草稿'); await take()
    await tap(page.locator('.line summary').first())
    await shot('6還沒排'); await tap(btn('看夕陽'))
    await done('6每日')
    await done('7出門前')
    await btn('可以出門了').waitFor(); await tap(btn('全部攤開')); await noOverflow('導圖'); await shot('8導圖'); await tap(btn('收起來'))
    await shot('8完成')
    console.log(`${place}：排好行程點 ${taps} 下`)

    // 改前面，後面要提醒；復原後回到可以出門
    await tap(page.locator('.steps li button').nth(0))
    await page.getByLabel('出發日', { exact: true }).fill('2027-05-01')
    await tap(btn('返回')); await page.getByText('重新確認').first().waitFor(); await shot('9重新確認')
    await tap(btn('改過什麼')); await tap(btn('復原上一步')); await page.screenshot({ path: `${shots || '/tmp'}/${place}-10紀錄.png` }); await tap(btn('關閉'))
    await btn('可以出門了').waitFor()
    // 重新打開資料還在；家人看不到修改按鈕
    await page.reload(); await btn('可以出門了').waitFor()
    // 家人：邀請、用他的手機看、回覆
    const tab = (t) => tap(page.locator('.tabs button', { hasText: t }))
    await page.locator('.tabs button', { hasText: '表格' }).click(); await noOverflow('表格'); await shot('11表格')
    await tab('大家'); await tap(btn('開車').first()); await tap(btn('找景點').first()); await tap(btn('邀請一起編').first()); await shot('11家人')
    await tap(btn('用他的手機看').first()); await noOverflow('家人'); await shot('12家人的手機')
    if (await btn('改過什麼').count() || await page.locator('.tabs').count()) errors.push('家人看得到規劃者的功能')
    await tap(page.locator('.daytiles button').nth(1)); await page.locator('.brief').waitFor()
    await tap(btn('想調整')); await page.getByRole('textbox', { name: '提議' }).fill('走慢一點'); await tap(btn('提議'))
    await page.getByText('說了想調整').waitFor(); await tap(btn(/的手機（模擬）/, false))
    await tap(btn("採用").first()); await page.getByText('想調整').waitFor()
    // 只想跟著走的人：不用打字，兩個選一個
    await tap(btn('跟著走').nth(1)); await tap(btn('邀請一起編').first()); await tap(btn('用他的手機看').nth(1)); await shot('12跟著走')
    if (await page.getByText('想做什麼？').count()) errors.push('跟著走的人還被要求許願')
    await tap(btn('想調整')); await shot('12二選一'); await tap(btn('走慢一點')); await tap(btn(/的手機（模擬）/, false))
    // 旅途：假裝出發，把每天每件事做完
    await tab('旅途'); await shot('13出發前'); await tap(btn('先走一遍看看')); await page.locator('.nextup').waitFor(); await noOverflow('旅途'); await shot('14下一件事')
    await tab('大家'); await tap(btn('用他的手機看').first()); await btn('做完了').waitFor(); await noOverflow('開車'); await shot('14開車的人'); await tap(btn(/的手機（模擬）/, false)); await tab('旅途')
    await fold('手機會這樣提醒'); await shot('15提醒')
    for (let n = 0; n < 90; n++) {
      if (await btn('做完了').count()) await btn('做完了').click()
      else if (await btn('明天就這樣').count()) { if (await page.locator('.tabs').count() && n < 9) await shot('16今晚'); await btn('明天就這樣').click() }
      else break
    }
    await page.getByText('平安到家').waitFor(); await tap(btn('分享給別人'))
    // 分享：先看別人看到什麼，再複製成自己的
    await shot('17分享'); await tap(btn('記住').first()); await tap(btn('看別人會看到什麼')); await noOverflow('分享頁'); await shot('18分享頁')
    await tap(btn('用這個當我的行程')); await page.getByText('參考「').waitFor(); await shot('19複製')
    await tap(btn('返回')); await fold('記得的習慣'); await fold('還在模擬的'); await noOverflow('首頁'); await shot('20首頁')
    await tap(btn('整理')); const many = await page.locator('.tile').count(); await tap(btn(/^拿掉/, false).first()); await shot('20整理'); await tap(btn('真的拿掉')); await page.waitForFunction((n) => document.querySelectorAll('.tile').length === n - 1, many)
    await tap(page.locator('.fest button', { hasText: '京都櫻花' })); await tap(btn('用這個開始規劃')); await page.getByText('京都櫻花想省錢').waitFor(); await shot('21節慶')
    console.log(`${place}：從排行程、出發到分享都走完`)
    // AI 先填：選好地方，其他先填成草稿，看過一次採用
    await tap(btn('返回')); taps = 0
    await tap(btn('開始一趟旅行')); await tap(page.locator('.big').first()); if (!await btn(`就去${place}`).count()) { await tap(page.locator('.mypick > summary')); await tap(btn(`看${place}`)) } await tap(btn(`就去${place}`)); await tap(btn('返回'))
    await tap(btn(/^AI 先幫我填/, false)); await page.locator('.desk button.primary.big').waitFor(); await noOverflow('草稿'); await shot('22草稿')
    await tap(page.locator('.desk button.primary.big')); await page.getByText('排了 5/5 天').waitFor(); await noOverflow('採用'); await shot('23採用')
    console.log(`${place}：AI 先填，點 ${taps} 下就有每天行程`)
    // 每一餐只推薦一家，一次採用；點開看得到其他家和沒選的原因
    await page.locator('.steps li button').nth(4).click(); taps = 0
    await page.locator('.line summary', { hasText: '推薦' }).first().click(); await page.locator('.bestmore summary').first().click(); await noOverflow('每一餐'); await shot('26每一餐')
    await tap(btn(/餐都照推薦/, false)); await page.locator('.line summary', { hasText: '晚餐：' }).first().waitFor(); await shot('27每一餐選好'); await btn('返回').click()
    console.log(`${place}：每一餐都選好點 ${taps} 下`)
    if (place === '日本') {
      await btn('返回').click(); await btn('開始一趟旅行').click()
      await page.getByLabel('跟 AI 說').fill('去東京三天、京都兩天，兩大一小，想泡溫泉'); await btn('送出').click(); await page.getByText('件事，對嗎').waitFor(); await shot('24一段話'); await btn('對，放進去').click()
      await page.locator('.askone').getByText('哪一天出發').waitFor(); await page.getByLabel('回答出發日').fill('2027-04-02'); await btn('對，放進去').click()
      await page.locator('.askone').getByText('預算上限').waitFor(); await noOverflow('一段話'); await shot('25問下一件'); await btn('預算 10 萬').click(); await btn('對，放進去').click(); await page.locator('.askone').waitFor({ state: 'detached' })
      console.log('一段話說完，缺的一次問一件，都走完')
    }
    await page.close()
  }
} catch (e) { if (shots) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${shots}/卡住-${only ?? ''}.png`, fullPage: true }); errors.push(String(e).slice(0, 900)) } finally { await browser.close(); await server.close() }
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
