import { hopeState, hopeTitle } from './hopes'
import { placeOf } from './places'
import { addDays } from './road'
import { budget, statusOf } from './status'
import { dueOf, mustOpen, OPEN_STATIONS, openChecks, templateOf } from './template'
import { COST_NAME as COST } from './words'
import type { StationId, Trip } from './types'

export type Tone = 'ok' | 'mid' | 'bad' | ''
export interface Node {
  id: 'where' | 'who' | 'days' | 'hopes' | 'cost' | 'missing' | 'talks' | 'steps' | 'changes'
  title: string
  /** 一眼看到的那個字 */
  value: string
  note: string
  tone: Tone
  lines: { text: string; tone: Tone }[]
  /** 要處理就去這一站；沒有就是看看而已 */
  go: StationId | null
}
const wan = (n: number) => (n >= 10_000 ? `${+(n / 10_000).toFixed(1)}萬` : Math.round(n).toLocaleString('en-US'))
const LEVEL = { estimate: '估計', checked: '已查價', booked: '已訂', actual: '實際' }
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`

/** 旅遊導圖：整趟的架構、缺的、錢和改動，一次看完。畫面和 AI 看的是同一份。 */
export function overviewOf(t: Trip): Node[] {
  const s = statusOf(t), b = budget(t)
  const name = (id: StationId) => templateOf(t.template).stations.find((x) => x.id === id)!.name
  const node = (id: Node['id'], title: string, value: string, note: string, tone: Tone, go: StationId | null, lines: Node['lines'] = []): Node => ({ id, title, value, note, tone, go, lines })

  const places = t.stops.map((x) => x.name), country = t.stops[0] && placeOf(t.stops[0].place).name
  const others = t.members.slice(1), ok = others.filter((m) => t.replies[m.id]?.ok && !t.replies[m.id]!.stale)
  const reply = (id: string): [string, Tone] => { const r = t.replies[id]; return r ? r.stale ? ['改過，要再看', 'mid'] : r.ok ? ['可以', 'ok'] : ['想調整', 'bad'] : t.invited[id] ? ['等回覆', 'mid'] : ['還沒邀請', ''] }
  const talks = t.proposals.filter((p) => p.status === 'open')
  const hopes = t.hopes.filter((h) => h.level !== 'ref'), placed = hopes.filter((h) => hopeState(t, h) === 'placed')
  const guess = b.lines.filter((l) => l.line?.status === 'estimate').map((l) => COST[l.key])
  const must = OPEN_STATIONS.flatMap((x) => mustOpen(t, x).map((c) => ({ x, text: `${dueOf(t, c.id)}：${c.text}` }))), soft = OPEN_STATIONS.flatMap((x) => openChecks(t, x)).length - must.length
  const undone = new Set(t.log.map((l) => l.undoes)), log = t.log.slice(1).filter((l) => !l.undoes && !undone.has(l.id)).slice(-5).reverse()

  return [
    node('where', '去哪', places.length ? [...new Set([country, ...places])].slice(0, 3).join('・') : '待選', t.start ? `${md(t.start)}–${md(addDays(t.start, t.days - 1))}，${t.days} 天` : `${t.days} 天，日期未定`, !places.length ? '' : t.start ? 'ok' : 'mid', places.length ? 'route' : 'pick',
      t.stops.map((x) => ({ text: `${x.name} ${x.nights} 晚`, tone: '' }))),
    node('who', '誰去', `${t.members.length} 人`, others.length ? `${ok.length}/${others.length} 人說可以` : '只有你', others.length && ok.length === others.length ? 'ok' : others.some((m) => reply(m.id)[1] === 'bad') ? 'bad' : others.length ? 'mid' : '', null,
      others.map((m) => ({ text: `${m.name}：${reply(m.id)[0]}`, tone: reply(m.id)[1] }))),
    node('days', '每天', t.plan.length ? `排了 ${Math.min(t.plan.length, t.days)}/${t.days} 天` : '還沒排', t.plan.length ? `${t.plan.filter((d) => d.kind === 'rest' || d.kind === 'easy').length} 天輕鬆或休息` : '選好地方就能先排一版', t.plan.length === t.days ? 'ok' : t.plan.length ? 'mid' : '', 'daily',
      t.plan.map((d, i) => ({ text: `第 ${i + 1} 天：${d.title}`, tone: '' }))),
    node('hopes', '想去的', hopes.length ? `排進 ${placed.length}/${hopes.length}` : '還沒許願', s.mustLeft ? `${s.mustLeft} 個一定要的還沒排` : hopes.length ? '一定要的都排了' : '', s.mustLeft ? 'bad' : hopes.length && placed.length === hopes.length ? 'ok' : hopes.length ? 'mid' : '', 'sights',
      hopes.map((h) => { const o = hopeState(t, h); return { text: `${hopeTitle(h).slice(0, 30)}：${o === 'placed' ? '排好了' : '還沒排'}`, tone: o === 'placed' ? 'ok' : h.level === 'must' ? 'bad' : 'mid' } as const })),
    node('cost', '花多少', b.range[1] ? b.range[0] === b.range[1] ? wan(b.range[0]) : `${wan(b.range[0])}–${wan(b.range[1])}` : '先不估', b.verdict ? { ok: '預算夠用', tight: '可能超過預算', over: '最低也超過預算' }[b.verdict] : guess.length ? '還是估計' : b.range[1] ? '都查過價' : '選好地方就會估', b.verdict ? ({ ok: 'ok', tight: 'mid', over: 'bad' } as const)[b.verdict] : guess.length ? 'mid' : b.range[1] ? 'ok' : '', 'book',
      b.lines.flatMap((l) => (l.line ? [{ text: `${COST[l.key]} ${wan(l.line.range[0])}${l.line.range[1] > l.line.range[0] ? `–${wan(l.line.range[1])}` : ''}，${LEVEL[l.line.status]}`, tone: l.line.status === 'estimate' ? 'mid' : 'ok' } as const] : []))),
    node('missing', '還缺', !t.stops.length ? '先選地方' : must.length ? `${must.length} 件` : t.stops.length ? '沒有' : '先選地方', must.length && t.stops.length ? '漏了就走不成' : soft > 0 ? `另有 ${soft} 件提醒` : '', must.length && t.stops.length ? 'mid' : t.stops.length ? 'ok' : '', must[0]?.x ?? null,
      [...must.map((m) => ({ text: m.text, tone: 'mid' as const })), ...t.deadlines.slice(0, 3).map((d) => ({ text: `${md(d.date)} 前：${d.title}`, tone: 'mid' as const }))]),
    node('talks', '討論', t.settled ? '定案了' : talks.length ? `${talks.length} 件在談` : '還沒有', t.settled ? `${t.settled.by}定案` : others.length ? '大家都能提、都能改' : '邀請家人一起編', t.settled ? 'ok' : talks.length ? 'mid' : '', null,
      talks.map((p) => ({ text: `${p.by}：${p.text.slice(0, 40)}（${Object.values(p.votes ?? {}).filter(Boolean).length} 人贊成）`, tone: '' as const }))),
    node('steps', '要做的七步', `完成 ${s.done} 步，共 ${s.total} 步`, s.next ? `下一步：${s.next.name}` : '可以出門了', s.recheck.length ? 'bad' : s.ready ? 'ok' : 'mid', s.next?.id ?? null,
      OPEN_STATIONS.map((x) => { const st = t.steps[x].status; return { text: `${name(x)}：${{ todo: '還沒', done: '好了', skipped: '先略過', recheck: '要重新確認' }[st]}`, tone: ({ todo: '', done: 'ok', skipped: 'mid', recheck: 'bad' } as const)[st] } })),
    node('changes', '改過什麼', log.length ? `${t.log.length - 1} 次` : '還沒改', log[0] ? log[0].summary.slice(0, 24) : '', '', null, log.map((l) => ({ text: `${l.by}：${l.summary.slice(0, 60)}`, tone: '' as const }))),
  ]
}
