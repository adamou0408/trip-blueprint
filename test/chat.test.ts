import { describe, expect, it } from 'vitest'
import { confirm, type Ctx } from '../src/core/actions'
import { simulated, talk, type Brain } from '../src/core/chat'
import { playExample } from '../src/core/examples'
import type { Role } from '../src/core/types'

let n = 0
const ctx = (role: Role = 'planner'): Ctx => ({ actor: { id: 'me', name: role, role }, via: 'screen', now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const base = playExample('seaside', ctx(), 'daily')
const say = (text: string, role?: Role) => talk(base, text, simulated, ctx(role))
describe('模擬的 AI', () => {
  it.each([
    ['五天，兩大一小', [{ name: 'trip.setBasics', input: { days: 5, adult: 2, kid: 1 } }]],
    ['十二天，3個大人1位長輩', [{ name: 'trip.setBasics', input: { days: 12, adult: 3, elder: 1 } }]],
    ['我一定要看海', [{ name: 'hope.add', input: { text: '看海', level: 'must' } }]],
    ['想泡温泉', [{ name: 'hope.add', input: { text: '泡温泉', level: 'want' } }]],
    ['第二天改轻松一点', [{ name: 'day.update', input: { id: base.plan[1]!.id, kind: 'easy' } }]],
  ])('聽得懂「%s」', async (text, calls) => expect((await say(text)).preview!.calls).toEqual(calls))
  it.each([['現在狀況如何', '步'], ['还缺什么', '還缺：'], ['大概花多少錢', '花多少：'], ['還缺什麼、花多少、改過什麼', '改過什麼：'], ['整趟狀況一次看', '每天：'], ['第一天做什麼', '第 1 天'], ['第九十天', '還沒有'], ['去哪好', '三個'], ['哈囉', '還不會']])('回答「%s」，不改行程', async (text, has) => {
    const r = await say(text)
    expect(r.text).toContain(has); expect(r.preview).toBeUndefined()
  })
  it('確認前不會改到，確認後記成 AI 代為操作', async () => {
    const before = structuredClone(base), p = (await say('改成九天')).preview!
    expect(base).toEqual(before)
    const t = confirm(base, p, { ...ctx(), via: 'ai' })
    expect(t.days).toBe(9); expect(t.log.at(-1)!.via).toBe('ai')
  })
  it('家人也能直接改；定案後說的話變成提議', async () => {
    const C = { ...ctx('companion'), actor: { id: base.members[1]!.id, name: '家人', role: 'companion' as const } }
    expect((await talk(base, '改成九天', simulated, C)).preview!.calls[0]!.name).toBe('trip.setBasics')
    expect((await talk({ ...base, settled: { by: '我', at: '' } }, '改成九天', simulated, C)).preview!.calls[0]).toEqual({ name: 'proposal.add', input: { text: '改成九天' } })
  })
  it('AI 亂叫功能也做不到', async () => {
    const bad = (name: string): Brain => ({ simulated: true, reply: async () => ({ text: '', calls: [{ name, input: {} }] }) })
    for (const x of ['trip.export', 'trip.delete', 'constructor']) expect(await talk(base, 'x', bad(x), ctx())).toEqual({ text: '沒有這個功能。' })
  })
})
