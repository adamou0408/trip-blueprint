import { ActionError, COST_NAME, execute, preview, type Call, type Ctx, type Preview } from './actions'
import type { Candidate } from './estimate'
import { PLACES } from './places'
import type { budget, statusOf } from './status'
import type { Now } from './road'
import type { Day, Trip } from './types'

/** 回答問題，或提出一批修改。真的 AI 和模擬的都用同一個樣子，之後直接替換。 */
export interface Reply { text: string; calls?: Call[] }
export interface Brain { simulated: boolean; reply(text: string, ask: <T>(name: string, input?: unknown) => T, trip: Trip, at: string): Promise<Reply> }
export interface Turn { text: string; preview?: Preview }

/** AI 只能查詢和提案；這裡只試算，人按確認才會寫入。 */
export async function talk(trip: Trip, text: string, brain: Brain, ctx: Ctx, at = ctx.now().slice(0, 16)): Promise<Turn> {
  const ai: Ctx = { ...ctx, via: 'ai' }
  const r = await brain.reply(text, (name, input = {}) => execute(trip, name, input, ai).result as never, trip, at)
  if (!r.calls?.length) return { text: r.text }
  try { return { text: r.text, preview: preview(trip, r.calls, ai) } } catch (e) {
    if (!(e instanceof ActionError)) throw e
    // 沒有修改權的人，改成給規劃者的提議
    if (e.code === 'forbidden' && ctx.actor.role === 'companion') return { text: '這要規劃者決定，我幫你提議。', preview: preview(trip, [{ name: 'proposal.add', input: { text: text.slice(0, 300) } }], ai) }
    return { text: `${e.message}。` }
  }
}

const TRAD: Record<string, string> = { 轻: '輕', 松: '鬆', 长: '長', 辈: '輩', 预: '預', 钱: '錢', 还: '還', 状: '狀', 况: '況', 现: '現', 确: '確', 认: '認', 费: '費', 较: '較', 过: '過', 么: '麼', 两: '兩', 国: '國', 个: '個', 点: '點', 变: '變', 议: '議', 须: '須', 湾: '灣', 韩: '韓', 门: '門' }
const N = '(\\d{1,2}|[一二兩三四五六七八九十]{1,3})'
const num = (s: string) => {
  if (/^\d/.test(s)) return +s
  const d = (c?: string) => (c ? '一二三四五六七八九'.indexOf(c === '兩' ? '二' : c) + 1 : 0)
  const [a, b] = s.split('十')
  return s.includes('十') ? (a ? d(a) : 1) * 10 + d(b) : d(s)
}
const yuan = (n: number) => n.toLocaleString('en-US')

/** 模擬的 AI：只認得幾種說法，不連外、不花錢。 */
export const simulated: Brain = {
  simulated: true,
  async reply(raw, ask, trip, at) {
    const t = [...raw.trim()].map((c) => TRAD[c] ?? c).join('')
    const nth = t.match(new RegExp(`第\\s*${N}\\s*天`))
    if (nth) {
      const n = num(nth[1]!)
      const day = trip.plan[n - 1]
      if (!day) return { text: `還沒有第 ${n} 天。` }
      const kind = /輕鬆|不要太累|太累/.test(t) ? 'easy' as const : /休息/.test(t) ? 'rest' as const : null
      if (kind) return { text: `把第 ${n} 天改成${kind === 'easy' ? '輕鬆' : '休息'}日。內容要不要拿掉，你再決定。`, calls: [{ name: 'day.update', input: { id: day.id, kind } }] }
      const d = ask<Day>('trip.day', { day: n })
      return { text: `第 ${n} 天：${d.title}。${d.items.map((i) => `${i.time} ${i.title}`).join('、')}` }
    }
    if (/下一件|接下來|等一下/.test(t)) {
      const n = ask<Now>('trip.now', { at })
      if (n.phase === 'before') return { text: `再 ${n.toGo} 天出發。` }
      if (n.next) return { text: `${n.next.time} ${n.next.title}。${n.next.onDay.length ? `帶著：${n.next.onDay.join('、')}。` : ''}` }
      return { text: n.phase === 'during' ? '今天都做完了，休息吧。' : n.phase === 'after' ? '這趟走完了。' : '先選出發日，排好每天行程。' }
    }
    if (/多少錢|花多少|花費|預算/.test(t)) {
      const b = ask<ReturnType<typeof budget>>('trip.budget')
      if (!b.range[1]) return { text: '資料還不夠，先不估。選好地方就能估。' }
      const open = b.lines.filter((l) => l.line?.status === 'estimate').map((l) => COST_NAME[l.key])
      return { text: `大約 ${yuan(b.range[0])} 到 ${yuan(b.range[1])} 元。${open.length ? `${open.join('、')}還是估計。` : '都查過價了。'}` }
    }
    if (/改過什麼|誰改/.test(t)) return { text: ask<{ by: string; summary: string }[]>('trip.history', { limit: 5 }).map((l) => `${l.by}：${l.summary}`).join('；') }
    if (/缺什麼|沒確認|沒做|還要做/.test(t)) {
      const o = ask<{ checks: { text: string }[] }[]>('trip.open').flatMap((x) => x.checks.map((c) => c.text))
      return { text: o.length ? `還有 ${o.length} 項，先做這三項：${o.slice(0, 3).join('、')}。` : '都勾好了。' }
    }
    if (/狀況|下一步|進度/.test(t)) {
      const s = ask<ReturnType<typeof statusOf>>('trip.status')
      return { text: s.next ? `完成 ${s.done} 站，下一步是「${s.next.name}」。${s.recheck.length ? `${s.recheck.join('、')}要重新確認。` : ''}${s.mustLeft ? `還有 ${s.mustLeft} 個「一定要」沒排。` : ''}` : '都確認好了，可以出門。' }
    }
    const place = PLACES.find((p) => t.includes(p.name))
    if (/去哪|比較|推薦/.test(t) && !place) {
      const c = ask<Candidate[]>('places.compare').slice(0, 3)
      return { text: `依這次的人和天數，先看這三個：${c.map((x) => `${x.place.name}${x.range ? `（${yuan(x.range[0])} 到 ${yuan(x.range[1])} 元）` : '（先不估）'}`).join('、')}。` }
    }
    const input: Record<string, number> = {}
    const days = t.match(new RegExp(`${N}\\s*天`))
    if (days) input.days = num(days[1]!)
    for (const [k, w] of [['adult', '大人?'], ['elder', '(?:長輩|老人)'], ['kid', '(?:小孩|孩子|小(?!時))']] as const) { const m = t.match(new RegExp(`${N}\\s*[個位]?\\s*${w}`)); if (m) input[k] = num(m[1]!) }
    const calls: Call[] = Object.keys(input).length ? [{ name: 'trip.setBasics', input }] : []
    if (place && /就去|決定/.test(t)) calls.push({ name: 'place.choose', input: { place: place.id, reason: raw.trim().slice(0, 200) } })
    else if (place && !trip.stops.length && !trip.shortlist.includes(place.id)) {
      if (trip.shortlist.length === 3) return { text: '候選已經有三個，先拿掉一個。' }
      calls.push({ name: 'place.shortlist', input: { places: [...trip.shortlist, place.id] } })
    }
    const wish = raw.trim().match(/(?:一定要|必[須须]|想要?|希望).+/)?.[0]
    if (!calls.length && (wish || /https?:\/\//.test(raw))) calls.push({ name: 'hope.add', input: { text: (wish && !/https?:\/\//.test(raw) ? wish.replace(/^(?:一定要|必[須须]|想要?|希望)/, '') : raw.trim()).slice(0, 2000), level: /一定要|必[須须]/.test(raw) ? 'must' : 'want' } })
    if (calls.length) return { text: '我聽到的是這樣，對嗎？', calls }
    return { text: '這句我還不會。可以試試「五天，兩大一小」「一定要看海」「第二天改輕鬆」「還缺什麼」。' }
  },
}
