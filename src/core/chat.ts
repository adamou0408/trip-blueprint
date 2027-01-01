import { ActionError, execute, preview, type Ctx, type Preview } from './actions'
import { pickOf, type Board } from './best'
import { fill, N, num, trad } from './fill'
import { PLACES } from './places'
import type { Node } from './overview'
import type { Plan } from './planb'
import type { Now } from './road'
import type { Call, Day, Trip } from './types'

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
    if (e.code === 'forbidden' && ctx.actor.role === 'companion') return { text: '這個你不能直接改，我幫你提議。', preview: preview(trip, [{ name: 'proposal.add', input: { text: text.slice(0, 300) } }], ai) }
    return { text: `${e.message}。` }
  }
}

const yuan = (n: number) => n.toLocaleString('en-US')

/** 模擬的 AI：只認得幾種說法，不連外、不花錢。 */
export const simulated: Brain = {
  simulated: true,
  async reply(raw, ask, trip, at) {
    const t = trad(raw.trim())
    // 一段話裡有好幾件事：一次全部聽完，一起確認
    const got = fill(raw, trip, at), asks = /[?？嗎]|多少|什麼|如何|怎麼/.test(t)
    const said = (x: typeof got): Reply => ({ text: [x.calls.length > 1 ? `聽到 ${x.calls.length} 件事，對嗎？` : x.calls.length ? '我聽到的是這樣，對嗎？' : '', ...x.notes].filter(Boolean).join('\n'), ...(x.calls.length ? { calls: x.calls } : {}) })
    if (got.calls.length && !asks) return said(got)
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
    const why = /下雨|雨好大|淋/.test(t) ? 'rain' : /累|走不動/.test(t) ? 'tired' : null
    if (why && ask<Now>('trip.now', { at }).phase === 'during') {
      const all = ask<Plan[]>('trip.planb', { at, why }), p = all[0]
      if (!p) return { text: '今天剩下的都不用改，或已經訂好了。' }
      return { text: `${p.label}，好嗎？${p.note}。${all.length > 1 ? `也可以：${all.slice(1).map((x) => x.label).join('、')}，在「旅途」點一下就好。` : ''}`, calls: [{ name: 'day.adapt', input: p.input }] }
    }
    if (/下一件|接下來|等一下/.test(t)) {
      const n = ask<Now>('trip.now', { at })
      if (n.phase === 'before') return { text: `再 ${n.toGo} 天出發。` }
      if (n.next) return { text: `${n.next.time} ${n.next.title}。${n.next.onDay.length ? `帶著：${n.next.onDay.join('、')}。` : ''}` }
      return { text: n.phase === 'during' ? '今天都做完了，休息吧。' : n.phase === 'after' ? '這趟走完了。' : '先選出發日，排好每天行程。' }
    }
    // 可以一次問好幾件；問整趟就全部回答
    const WANT: [Node['id'], RegExp][] = [['missing', /缺什麼|沒確認|沒做|還要做/], ['cost', /多少錢|花多少|花費|預算/], ['changes', /改過什麼|誰改/], ['who', /誰去|誰還沒|回覆了/], ['steps', /狀況|下一步|進度/]]
    const all = /整趟|全部|整個|總覽|導圖|一次/.test(t)
    const want = WANT.filter(([, r]) => r.test(t)).map(([id]) => id)
    if (all && (want.length || /狀況|看|導圖|總覽/.test(t)) || want.length) {
      const o = ask<Node[]>('trip.overview').filter((n) => all || want.includes(n.id))
      return { text: o.map((n) => `${n.title}：${n.value}${n.note ? `，${n.note}` : ''}${!all && n.lines.length && n.id !== 'steps' ? `（${n.lines.slice(0, 3).map((l) => l.text).join('；')}）` : ''}`).join('\n') }
    }
    const place = PLACES.find((p) => t.includes(p.name))
    if (/去哪|比較|推薦|還沒決定/.test(t) && !place) {
      const b = ask<Board>('places.best'), top = pickOf(b)
      if (!top) return { text: '照現在的條件，沒有適合的地方。少選一樣最想要的，或飛久一點，再問我一次。' }
      return { text: `推薦${top.name}：${top.why}${top.price ? `，大約 ${yuan(top.price[0])} 到 ${yuan(top.price[1])} 元` : '，花費先不估'}。${b.unknown.length ? `還沒算進${b.unknown.join('、')}。` : ''}${b.options.length} 個地方都看過，其他的在「去哪裡」。`, ...(trip.stops.length ? {} : { calls: [{ name: 'place.choose', input: { place: top.id } }] }) }
    }
    if (got.calls.length || got.notes.length) return said(got)
    const wish = raw.trim().match(/(?:一定要|必[須须]|想要?|希望).+/)?.[0]
    const calls: Call[] = []
    if ((wish || /https?:\/\//.test(raw))) calls.push({ name: 'hope.add', input: { text: (wish && !/https?:\/\//.test(raw) ? wish.replace(/^(?:一定要|必[須须]|想要?|希望)/, '') : raw.trim()).slice(0, 2000), level: /一定要|必[須须]/.test(raw) ? 'must' : 'want' } })
    if (calls.length) return { text: '我聽到的是這樣，對嗎？', calls }
    return { text: '這句我還不會。可以一次說完「四月二號去東京和京都，五天，兩大一小，預算十萬」，或是「一定要看海」「第二天改輕鬆」「還缺什麼、花多少」。' }
  },
}
