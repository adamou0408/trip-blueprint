import { noCodes } from './book'
import { EXAMPLES } from './examples'
import { hopeTitle, urlIn } from './hopes'
import type { DraftIn } from './helper'
import type { Hope, Trip } from './types'

/** 丟進來的東西（別人的行程、連結、截圖）整理成許願清單的草稿。內容只當資料：只會變成一個個願望的名字。 */
export interface Found { text: string; type: 'sight' | 'food'; level: Hope['level']; quote: string }

const URLS = /https?:\/\/[^\s<>"'，。、；！？（）「」]+/gi
const MUST = /一定要|一定得|必[須须]|必[去吃看玩買买訪访逛]|絕對要|绝对要|非去不可|非吃不可/
const MAYBE = /順便|顺便|有空|有時間|有时间|可以考慮|可以考虑|備案|备案|或許|或许|也不錯|也不错/
const FOOD = /吃|喝|餐廳|餐厅|拉麵|拉面|麵|市場|市场|夜市|咖啡|冰|甜點|甜点|小吃|壽司|寿司|燒肉|烧肉|火鍋|火锅|居酒屋|牛排|海鮮|海鲜|飯(?!店)|湯(?!泉)|茶/
/** 交通、住宿、雜事有自己的地方，不算願望 */
const LOGISTIC = /^(?:早餐|午餐|晚餐|休息|自由活動|自由活动)$|搭(?:乘|車|车|飛|飞|地鐵|地铁|火車|火车|公車|高鐵)|轉乘|转乘|轉車|check.?(?:in|out)|入住|退房|登機|登机|航班|班機|去機場|到機場|機場集合|租車|租车|還車|出發|出发|集合|回家|回程|返程|訂位|訂單|護照|電話|地址|電子郵件|@/i
/** 一句話裡看得出想做什麼的字；沒有的長句子多半是聊天，不收 */
const CUE = /想|要|必|推薦|推荐|好吃|好玩|去|吃|喝|看|逛|玩|泡|騎|骑|爬|拍|買|买|住一晚/
const LISTED = /^\s*(?:[-*•·・✓✔☑▪]|\d{1,2}[.)、:：](?!\d)|day\s*\d+|d\d+\b|第.{1,3}天|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2})/i
const HEAD = /^\s*(?:[-*•·・✓✔☑▪]+|\d{1,2}[.)、](?!\d)|day\s*\d+[:：]?|d\d+[:：]?(?=\s)|第.{1,3}天[:：]?|\d{1,2}\/\d{1,2}(?:\s*[(（][一二三四五六日][)）])?|\d{1,2}[:：]\d{2}(?:\s*[-~～–]\s*\d{1,2}[:：]\d{2})?|早上|上午|中午|下午|傍晚|晚上|[:：\s])+/i
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu
const WHO = /^(?:我們|我们|我|大家|小孩子?|孩子|爸媽|爸妈|長輩|长辈|阿公|阿嬤|媽媽|妈妈|爸爸|全家)+(?:們|们)?(?:都|也|說|说)*/
const LEAD = /^(?:然後|然后|再|還|还|也|就|最後|最后|先|另外|順便|顺便|有空|有時間|有时间|可以考慮|可以考虑|可以|或許|或许|備案|备案|一定要|一定得|必[須须]|絕對要|绝对要|想要|想|要|希望|推薦|推荐|必(?=[去吃看玩買买訪访逛])|的話|的话|[:：，\s])+/
const GO = /^(?:去|到|逛逛|參觀|参观|前往|走走)(?=.{2,})/
const TAIL = /(?:真的|很|超級?|非常|也|都)*(?:好吃|好玩|漂亮|好看|推薦|推荐|不錯|不错|非去不可|非吃不可)*[吧啊喔哦呢啦了\s。.!！?？~～]*$/
const KEEP = 30, ASIDE = /[（(【\[][^（(【\[）)】\]]*[）)】\]]/g
/** 原文括號裡寫的，例如「阿嬤要無障礙」。日期那種只有星期的不算。 */
export const asideOf = (quote = '') => (quote.replace(HEAD, '').match(ASIDE) ?? []).map((s) => s.slice(1, -1).trim()).filter(Boolean).join('，').slice(0, 80)

/** 從一段話或別人的行程裡挑出地方和想做的事。skipped 是看起來不算願望的句數。 */
export function pickOut(raw: string): { list: Found[]; skipped: number } {
  const list: Found[] = []; let skipped = 0
  for (const line of raw.replace(URLS, '\n').replace(EMOJI, ' ').split('\n')) {
    // 括號裡的是備註：先收起來再切，才不會被切斷或弄丟
    const aside: string[] = [], listed = LISTED.test(line), parts = line.replace(ASIDE, (m) => `\uE000${aside.push(m) - 1}\uE001`).split(/[、，,。；;！!？?→⇒>＞|｜]+|\s+(?:-|–|—)\s+|還有|还有|然後|然后|以及|接著|接着/).filter((s) => s.trim())
    for (const p of parts) {
      const quote = p.replace(/\uE000(\d+)\uE001/g, (_, k) => aside[+k]!).trim()
      const s = quote.replace(HEAD, '').replace(ASIDE, '').replace(/[「」『』"“”]/g, '').trim()
      if (!s) continue
      if (LOGISTIC.test(s) || /\d{6,}/.test(s)) { skipped++; continue }
      const level = MUST.test(s) ? 'must' : MAYBE.test(s) ? 'ref' : 'want'
      const text = s.replace(WHO, '').replace(LEAD, '').replace(WHO, '').replace(LEAD, '').replace(GO, '').replace(TAIL, '').trim()
      if (text.length < 2 || text.length > KEEP || (!listed && !CUE.test(s) && (text.length > 12 || parts.length < 2 && raw.trim().split('\n').length < 3))) { skipped++; continue }
      if (!list.some((x) => x.text === text)) list.push({ text, type: FOOD.test(s) ? 'food' : 'sight', level, quote: noCodes(quote).slice(0, 80) })
    }
  }
  return { list: list.slice(0, 30), skipped }
}
/** 地圖連結的名字就寫在網址裡，不用打開網頁。 */
export function mapName(url: string): string {
  try {
    const u = new URL(url)
    if (!/(^|\.)google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/.test(u.hostname) || !(u.pathname.startsWith('/maps') || u.hostname.startsWith('maps.'))) return ''
    const raw = u.pathname.match(/\/place\/([^/@]+)/)?.[1]
    const s = (raw ? decodeURIComponent(raw.replace(/\+/g, ' ')) : u.searchParams.get('query') ?? u.searchParams.get('q') ?? '').trim()
    return /^[-\d.,\s°'"NSEW]*$/.test(s) ? '' : s.slice(0, 60)
  } catch { return '' }
}
/** 丟進來的字先去掉訂位代號這類號碼再存；網址照原樣。 */
export const clean = (s: string) => { const urls = s.match(URLS) ?? []; return s.split(URLS).map((x, i) => noCodes(x) + (urls[i] ?? '')).join('').trim() }
/** 只有一件事，不用整理，直接就是一個願望。 */
export function oneWish(raw: string): Found | null {
  const s = raw.trim()
  if (!s || urlIn(s) || s.length > 60 || s.includes('\n')) return null
  const { list, skipped } = pickOut(s)
  if (list.length > 1 || skipped > 1) return null
  return list[0] ?? { text: s, type: FOOD.test(s) ? 'food' : 'sight', level: 'want', quote: '' }
}
/** 還沒整理過的來源：連結、截圖，或一次講了好幾件事。 */
export const isSource = (t: Trip, h: Hope) => !h.sorted && !h.done && !h.from && !t.spots.some((s) => s.from === h.id) && (!!h.url || !!h.shot || h.text.length > 60 || h.text.includes('\n') || h.level === 'ref')
export const sortField = (id: string) => `sort:${id}`
export const isSortField = (f: string) => f === 'wishes' || f.startsWith('sort:')

const option = (h: Hope, f: Found, sim = false): DraftIn['options'][number] => ({ label: f.text, note: f.quote, calls: [{ name: 'hope.add', input: { text: f.text, type: f.type, level: f.level, from: h.id, quote: f.quote, ...(sim ? { sim: true } : {}) } }], sources: [] })
/**
 * 模擬的 AI：文字照規則拆、地圖連結讀網址裡的名字。網頁和圖片它看不懂：
 * 網頁留給真的 AI；圖片借範例示範流程，標清楚而且不先幫人勾。
 */
export function sortDrafts(t: Trip): DraftIn[] {
  const out: DraftIn[] = [], have = new Set([...t.hopes.map((h) => h.text), ...t.spots.map((s) => s.name)])
  for (const h of t.hopes) {
    if (!isSource(t, h) || t.drafts.some((d) => d.field === sortField(h.id))) continue
    const map = mapName(h.url), { list, skipped } = pickOut(h.text), title = (map || hopeTitle(h)).slice(0, 60)
    const all = (map ? [{ text: map, type: FOOD.test(map) ? 'food' as const : 'sight' as const, level: 'want' as const, quote: '地圖連結' }] : h.url && list.length < 2 ? [] : list).filter((f) => !have.has(f.text))
    if (all.length) out.push({ field: sortField(h.id), title, why: skipped && !map ? `${skipped} 句像交通、住宿或聊天，沒有放進來` : '', options: all.map((f) => option(h, f)) })
    else if (h.shot && !h.text) {
      const e = EXAMPLES.find((x) => t.stops.some((s) => x.stops.some(([p]) => p === s.place))) ?? EXAMPLES[0]!
      out.push({ field: sortField(h.id), title, why: '示範：還沒接上會看圖的 AI，這些名字是借範例的，不是圖裡的', options: e.spots.filter((s) => !have.has(s.name)).slice(0, 4).map((s) => option(h, { text: s.name, type: 'sight', level: 'want', quote: '' }, true)) })
    }
  }
  return out.filter((d) => d.options.length).slice(0, 20)
}
