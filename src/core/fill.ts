import { CITIES, landOf, type City } from './cities'
import { PLACES, placeOf } from './places'
import type { Age, Call, Trip, Wish } from './types'

const PAIRS = '轻輕松鬆长長辈輩预預钱錢还還状狀况況现現确確认認费費较較过過么麼两兩国國个個点點变變议議须須湾灣韩韓门門万萬东東岛島们們爷爺妈媽边邊温溫乐樂园園动動号號发發从從图圖龙龍级級冈岡绳繩罗羅兰蘭马馬伦倫苏蘇黎黎乌烏瑞瑞济濟广廣泽澤兴興鲜鮮飞飛宾賓馆館车車买買带帶孙孫儿兒岁歲对對这這时時间間会會没沒决決红紅叶葉赏賞樱櫻滑滑雪雪庙廟宁寧静靜华華欧歐亚亞义義腊臘显顯听聽说說话話让讓给給请請问問约約总總数數超超内內额額冲沖礼禮鲁魯尔爾顿頓纳納贝貝几幾'
const TRAD: Record<string, string> = Object.fromEntries([...PAIRS].reduce<[string, string][]>((a, c, i, all) => (i % 2 ? a : [...a, [c, all[i + 1]!]]), []))
/** 語音常常聽成簡體；一個字換一個字，位置不變。 */
export const trad = (s: string) => [...s].map((c) => TRAD[c] ?? c).join('')
export const N = '(\\d{1,2}|[一二兩三四五六七八九十]{1,3})'
export const num = (s: string) => {
  if (/^\d/.test(s)) return +s
  const d = (c?: string) => (c ? '一二三四五六七八九'.indexOf(c === '兩' ? '二' : c) + 1 : 0)
  const [a, b] = s.split('十')
  return s.includes('十') ? (a ? d(a) : 1) * 10 + d(b) : d(s)
}
const WISH: [Wish, RegExp][] = [['food', /美食|小吃|好吃|吃東西/], ['city', /逛街|購物|買東西/], ['culture', /古蹟|老街|寺廟|神社|歷史/], ['nature', /爬山|看山|健行|湖|大自然/], ['sea', /看海|海邊|玩水|沙灘|浮潛/], ['snow', /滑雪|看雪|玩雪/], ['park', /樂園|遊樂園|迪士尼|環球影城/], ['animal', /動物|水族館/], ['spa', /溫泉|泡湯/]]
const MONEY = `(\\d{1,8}(?:,\\d{3})*(?:\\.\\d)?|[一二兩三四五六七八九十百]{1,4})\\s*(萬|千|元|塊)?`
const amount = (n: string, unit = '') => Math.round((/\d/.test(n) ? +n.replace(/,/g, '') : n.includes('百') ? num(n.split('百')[0]!) * 100 + num(n.split('百')[1] || '') : num(n)) * ({ 萬: 1e4, 千: 1e3 }[unit] ?? 1))

const NEED: [string, RegExp][] = [['會暈車', /暈車/], ['要午睡', /午睡/], ['走不久', /走不久|走不動|膝蓋/], ['要推車', /推車|嬰兒車/], ['吃素', /吃素/], ['怕曬', /怕曬/]]

export interface Filled { calls: Call[]; /** 聽到了但不能自己決定的 */ notes: string[] }
/** 一段話裡有幾件事就拆成幾個修改，一次給人確認。聽不準的不猜，列在 notes。 */
export function fill(raw: string, trip: Trip, at: string): Filled {
  const src = [...raw.trim()], notes: string[] = [], calls: Call[] = []
  let t = trad(src.join(''))
  const cut = (r: RegExp) => { const m = t.match(r); if (m) t = t.slice(0, m.index) + '＿'.repeat(m[0].length) + t.slice(m.index! + m[0].length); return m }
  const clause = t.split(/[，。；！\n,;!]|(?<=[^\d])、/)
  // 「從台北出發」「第二天」不是要去的地方和天數
  while (cut(/從[^，。,]{1,6}出發|第\s*[\d一二兩三四五六七八九十]{1,3}\s*天/)) { /* 全部拿掉 */ }

  // 日期：今年過了就是明年
  const year = +at.slice(0, 4), full = cut(new RegExp(`(?:(\\d{4})\\s*年?\\s*[-/]?\\s*)?${N}\\s*(?:月|/)\\s*${N}\\s*[日號]?`)) ?? cut(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  let start = ''
  if (full) {
    const iso = (y: number) => `${y}-${String(num(full[2]!)).padStart(2, '0')}-${String(num(full[3]!)).padStart(2, '0')}`, y = full[1] ? +full[1] : iso(year) >= at.slice(0, 10) ? year : year + 1, d = new Date(`${iso(y)}T00:00:00Z`)
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso(y)) start = iso(y); else notes.push('日期聽起來怪怪的，再說一次？')
  }
  const mon = start ? null : cut(new RegExp(`(下個|${N})\\s*月`)), month = mon ? (mon[1] === '下個' ? (+at.slice(5, 7) % 12) + 1 : num(mon[2]!)) : 0

  // 預算：要說「預算、以內」，或整句只有一個金額
  const cap = cut(new RegExp(`(?:預算|上限|不要?超過|最多花?)[^\\d一二兩三四五六七八九十百，。]{0,6}${MONEY}`)) ?? cut(new RegExp(`${MONEY}\\s*(?:以內|以下)`)) ?? t.match(/^\s*([\d,.]{1,12}|[一二兩三四五六七八九十百]{1,4})\s*(萬|千|元)\s*[元塊]?$/), limit = cap ? amount(cap[1]!, cap[2]) : 0

  // 地方：先找長的名字；同名的看有沒有說是哪一國，沒說就請人講清楚
  const at0 = new Map<number, { name: string; list: City[] }>(), lands: { i: number; place: string }[] = []
  for (const name of [...new Set(CITIES.flatMap((c) => [c.name, ...(c.also ?? [])]).filter((x) => x.length > 1))].sort((a, b) => b.length - a.length)) {
    const m = /^[A-Za-z ]+$/.test(name) ? t.match(new RegExp(`(?<![A-Za-z])${name}(?![A-Za-z])`, name.length < 3 ? '' : 'i')) : t.match(name)
    // 「富士山的日出」是想看的東西，不是要住的一站
    if (!m || t[m.index! + m[0].length] === '的') continue
    at0.set(m.index!, { name, list: CITIES.filter((c) => c.name === name || c.also?.includes(name)) })
    t = t.slice(0, m.index) + '＃'.repeat(m[0].length) + t.slice(m.index! + m[0].length)
  }
  for (const p of PLACES) { const i = t.indexOf(p.name); if (i >= 0) lands.push({ i, place: p.id }) }
  const said = new Set([...lands.map((x) => x.place), ...[...at0.values()].filter((x) => x.list.length === 1).map((x) => x.list[0]!.place)])
  const stops: { place: string; name: string; nights?: number }[] = []; let byDay = false
  for (const [i, x] of [...at0].sort((a, b) => a[0] - b[0])) {
    const list = x.list.length > 1 ? x.list.filter((c) => said.has(c.place)) : x.list
    if (list.length !== 1) { notes.push(`「${x.name}」有好幾個：${x.list.map((c) => c.hint ?? `${placeOf(c.place).name}的${c.name}`).join('，還是')}？`); continue }
    const stay = t.slice(i + x.name.length).match(new RegExp(`^\\s*(?:住|待|玩|去)?\\s*${N}\\s*([天晚夜])`)); byDay = stay?.[2] === '天'
    if (stay) t = t.slice(0, i + x.name.length) + '＿'.repeat(stay[0].length) + t.slice(i + x.name.length + stay[0].length)
    stops.push({ place: list[0]!.place, name: list[0]!.name, ...(stay ? { nights: num(stay[1]!) } : {}) })
  }
  // 說「幾天」是連頭帶尾：最後一站少住一晚，總天數才對
  if (byDay && stops.length && stops.at(-1)!.nights) stops.at(-1)!.nights!--
  // 「法國巴黎」是一個地方，不是兩站
  for (const s of [...stops]) { const land = landOf(s.name), i = stops.findIndex((x) => x.name === land); if (i >= 0) { if (s.nights === undefined && stops[i]!.nights !== undefined) s.nights = stops[i]!.nights!; stops.splice(i, 1) } }
  const only = lands.sort((a, b) => a.i - b.i).filter((l) => !stops.some((s) => s.place === l.place)).map((l) => ({ place: l.place, name: placeOf(l.place).name } as (typeof stops)[number]))
  const where = [...stops, ...only]

  // 人數和天數
  const basics: Record<string, unknown> = {}
  const weeks = cut(new RegExp(`${N}\\s*個?\\s*(?:星期|禮拜|週|周)(?![一二三四五六日天])`)), days = cut(new RegExp(`${N}\\s*天`))
  for (const [k, w] of [['adult', '(?:大人?|成人)'], ['elder', '(?:長輩|老人)'], ['kid', '(?:小孩|孩子|小朋友|小(?!時))']] as const) { const m = t.match(new RegExp(`${N}\\s*[個位]?\\s*${w}`)); if (m) basics[k] = num(m[1]!) }
  if (basics.adult === undefined) { const me = /我/.test(t) ? 1 : 0, mate = /老婆|老公|太太|先生|男友|女友|另一半/.test(t) ? 1 : 0; if (mate) basics.adult = 1 + mate; else if (me && /帶|陪/.test(t)) basics.adult = 1 }
  if (!Object.keys(basics).length) { const m = t.match(new RegExp(`${N}\\s*個?人`)); if (m) basics.adult = num(m[1]!) }
  // 已經說了幾大幾小，後面提到爸爸多半是在說他怎麼了；有「帶、和」才是多一個人
  const plus = (basics.adult === undefined && !/暈車|午睡|走不久|走不動|膝蓋|吃素|怕曬|過敏/.test(t)) || /(?:帶|陪|和|跟|加上?|還有)[^，。\d]{0,3}(?:爸|媽|爺|奶|阿公|阿嬤|外公|外婆|公婆)/.test(t)
  if (basics.elder === undefined && plus) { const e = /爸媽|爺爺奶奶|外公外婆|阿公阿嬤|公婆/.test(t) ? 2 : [/爸爸|我爸/, /媽媽|我媽/, /爺爺|阿公|外公/, /奶奶|阿嬤|外婆/].filter((r) => r.test(t)).length; if (e) basics.elder = e }
  const mouths = t.match(new RegExp(`一家\\s*${N}\\s*口`))
  if (mouths && basics.kid === undefined) notes.push(`一家${mouths[1]}口裡，有幾個小孩、幾個長輩？`)
  const fixed = where.reduce((n, s) => n + (s.nights ?? 0), 0), open = where.filter((s) => s.nights === undefined).length
  if (days) basics.days = num(days[1]!); else if (weeks) basics.days = num(weeks[1]!) * 7; else if (fixed && !open) basics.days = fixed + 1
  if (month && month <= 12) basics.month = month
  // 想要的玩法只在一段話裡順便記；單獨一句留給許願清單，保留原話
  const wants = WISH.filter(([w, r]) => r.test(t) && !trip.wishes.includes(w)).map(([w]) => w)
  const hopes = clause.map((c) => ({ c, must: /一定要|必須|非.{1,8}不可/.test(c) })).filter((x) => x.must)
  const other = Object.keys(basics).length || where.length || start || limit
  const soft = wants.filter((w) => !hopes.some((h) => WISH.find(([k]) => k === w)![1].test(h.c)))
  if (other && soft.length) basics.wishes = [...trip.wishes, ...soft].slice(0, 3)
  // 說得出是誰的需求直接帶入，標成猜的；說不出是誰才請人點
  const grew = (a: Age) => Math.max(0, Number(basics[a] ?? 0) - trip.members.filter((m) => m.age === a).length) > 0, has = (a: Age) => Number(basics[a] ?? trip.members.filter((m) => m.age === a).length) > 0
  const heard: { age: Age; need: string; as?: string }[] = [], whose: string[] = []
  for (const c of clause) for (const [need, r] of NEED) {
    const word = c.match(r)?.[0]
    if (!word) continue
    const old = c.match(/爸爸|媽媽|爺爺|奶奶|阿公|阿嬤|外公|外婆|公公|婆婆/)?.[0], age: Age | null = old || /長輩|老人|爸媽|公婆/.test(c) ? 'elder' : /小孩|孩子|小朋友|小的|女兒|兒子|寶寶|弟弟|妹妹/.test(c) ? 'kid' : null
    if (!age || !has(age)) { whose.push(word); continue }
    // 長輩走不久、小孩要午睡本來就會先猜好，不用再說一次
    if (trip.members.some((m) => m.age === age && m.needs.includes(need)) || (grew(age) && need === (age === 'elder' ? '走不久' : '要午睡'))) continue
    if (!heard.some((h) => h.age === age && h.need === need)) heard.push({ age, need, ...(old ? { as: old } : {}) })
  }
  if (heard.length) basics.needs = heard
  if (whose.length) notes.push(`${[...new Set(whose)].join('、')}聽到了，到「同行需求」點一下是誰`)
  if (Object.keys(basics).length) calls.push({ name: 'trip.setBasics', input: basics })

  // 去哪裡：在比較的放進候選；已經有路線就往後加
  if (where.length && !trip.stops.length) {
    if (/還是|或者?|比較|考慮/.test(t) && where.length > 1) { const list = [...new Set([...trip.shortlist, ...where.map((w) => w.place).filter((p) => p !== 'other')])]; if (list.length > 3) notes.push('一次先比三個地方'); calls.push({ name: 'place.shortlist', input: { places: list.slice(0, 3) } }) }
    else {
      if (where[0]!.place !== 'other') calls.push({ name: 'place.choose', input: { place: where[0]!.place, reason: raw.trim().slice(0, 200) } })
      if (stops.length || where.length > 1) {
        const total = Math.max(where.length, (Number(basics.days) || trip.days) - 1); let left = Math.max(open, total - fixed), k = open
        calls.push({ name: 'stops.set', input: { stops: where.map((s) => { const n = s.nights ?? Math.ceil(left / k); if (s.nights === undefined) { left -= n; k-- } return { place: s.place, name: s.name, nights: n } }) } })
      }
    }
  } else for (const s of where) if (!trip.stops.some((x) => x.place === s.place && (x.name === s.name || s.name === placeOf(s.place).name))) calls.push({ name: 'stops.add', input: { place: s.place, name: s.name } })
  if (start) calls.push({ name: 'trip.setStart', input: { start } })
  if (limit >= 1000) calls.push({ name: 'cap.set', input: { cap: limit } })
  if (other) for (const h of hopes) { const text = h.c.replace(/^.*?(?:一定要|必須)/, '').trim(); if (text) calls.push({ name: 'hope.add', input: { text, level: 'must' } }) }
  for (const s of where) if (s.place === 'other') notes.push(`${s.name}先排進路線；入境、警示和花費手上還沒有資料`)
  if (!month && !start && /暑假|寒假|過年|連假/.test(t)) notes.push(`${t.match(/暑假|寒假|過年|連假/)![0]}是幾月幾號出發？`)
  if (/過敏|用藥|吃藥/.test(t)) notes.push('過敏和用藥請到「同行需求」自己寫，這個我不猜')
  return { calls, notes }
}

/** 這句話有沒有說誰去；說了剛好跟預設一樣，也不用再問。 */
export const saidPeople = (text: string, t: Trip, at: string) => fill(text, t, at).calls.some((c) => c.name === 'trip.setBasics' && ['adult', 'elder', 'kid'].some((k) => k in (c.input as object)))
/** 還缺的事一次只問一件；回答完才問下一件。 */
export interface Ask { id: 'where' | 'people' | 'when' | 'cap'; text: string; hints: string[] }
export function askNext(t: Trip, skip: string[] = []): Ask | null {
  const all: (Ask | false)[] = [
    !t.stops.length && { id: 'where', text: '想去哪裡？可以說好幾個地方', hints: t.shortlist.length ? t.shortlist.map((p) => `就去${placeOf(p).name}`) : ['去台灣', '去日本', '還沒決定去哪'] },
    !t.log.some((l) => l.action === 'trip.setBasics' && l.changes.some((c) => c.path[0] === 'members')) && t.members.length === 2 && { id: 'people', text: '誰要去？', hints: ['兩個大人', '兩大一小', '兩大兩小、一個長輩'] },
    !t.start && { id: 'when', text: t.month ? `${t.month} 月的哪一天出發？` : '哪一天出發？', hints: [] },
    t.cap === null && { id: 'cap', text: '預算上限大概多少？', hints: ['預算 5 萬', '預算 10 萬', '預算 20 萬'] },
  ]
  return all.find((a): a is Ask => !!a && !skip.includes(a.id)) ?? null
}
