import { describe, expect, it } from 'vitest'
import { confirm, execute, type Ctx } from '../src/core/actions'
import { simulated, talk, type Brain } from '../src/core/chat'
import { createTrip } from '../src/core/actions'
import { askNext, fill, saidPeople } from '../src/core/fill'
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
  it.each([['現在狀況如何', '步'], ['还缺什么', '還缺：'], ['大概花多少錢', '花多少：'], ['還缺什麼、花多少、改過什麼', '改過什麼：'], ['整趟狀況一次看', '每天：'], ['第一天做什麼', '第 1 天'], ['第九十天', '還沒有'], ['去哪好', '推薦'], ['哈囉', '還不會']])('回答「%s」，不改行程', async (text, has) => {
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

describe('說一段話就填好', () => {
  const T = '2027-01-01T09:00', blank = createTrip({}, ctx()), hear = (x: string, t = blank) => fill(x, t, T)
  const call = (x: string, name: string, t = blank) => hear(x, t).calls.find((c) => c.name === name)?.input
  it('一段話拆成好幾件，一次確認，順序對得上', async () => {
    const r = await talk(blank, '四月二號從台北出發，去东京三天、京都两天，两大一小，想泡温泉，一定要看富士山的日出，预算十万', simulated, ctx(), T)
    expect(r.preview!.calls.map((c) => c.name)).toEqual(['trip.setBasics', 'place.choose', 'stops.set', 'trip.setStart', 'cap.set', 'hope.add'])
    const t = confirm(blank, r.preview!, { ...ctx(), via: 'ai' })
    expect(t).toMatchObject({ days: 5, start: '2027-04-02', cap: 100000, wishes: ['spa'] }); expect(t.members.map((m) => m.age)).toEqual(['adult', 'adult', 'kid']); expect(t.stops.map((s) => [s.name, s.nights])).toEqual([['東京', 3], ['京都', 1]])
    expect(t.hopes[0]).toMatchObject({ level: 'must' })
  })
  it('沒說幾晚就平均分；只說國家就選那一國；過了的日期算明年；只有月份就記月份', () => {
    expect((call('去羅馬、威尼斯和琉森，十天', 'stops.set') as any).stops.map((s: any) => s.nights)).toEqual([3, 3, 3])
    expect(hear('想去日本').calls.map((c) => c.name)).toEqual(['place.choose']); expect(call('12/31 出發', 'trip.setStart')).toEqual({ start: '2027-12-31' }); expect(fill('1月2日出發', blank, '2027-03-01T00:00').calls[0]!.input).toEqual({ start: '2028-01-02' })
    expect(call('七月去首爾', 'trip.setBasics')).toEqual({ month: 7 })
  })
  it('在比較的放候選，已經有路線就加一站', () => { expect(call('日本還是韓國好', 'place.shortlist')).toEqual({ places: ['japan', 'korea'] }); expect(call('也去墾丁', 'stops.add', base)).toEqual({ place: 'taiwan', name: '墾丁' }) })
  it('家人的稱呼聽得懂；聽不準的用問的，不猜', () => {
    expect(call('我跟老婆帶爸媽和兩個小孩去沖繩', 'trip.setBasics')).toEqual({ adult: 2, elder: 2, kid: 2 })
    expect(hear('去溫哥華')).toEqual({ calls: [], notes: [expect.stringContaining('加拿大的溫哥華')] }); expect(call('去加拿大的溫哥華', 'stops.set')).toMatchObject({ stops: [{ place: 'canada', name: '溫哥華' }] })
    expect(hear('一家四口').notes[0]).toContain('幾個小孩'); expect(hear('小孩對蝦過敏').notes[0]).toContain('同行需求'); expect(hear('2月30日出發').calls).toEqual([])
  })
  it('金額要說是預算才算；問花多少不會改預算', async () => {
    for (const [x, n] of [['預算8萬', 80000], ['十五萬以內', 150000], ['預算大概 120,000 元', 120000], ['20萬', 200000], ['預算 5 萬', 50000]] as const) expect(call(x, 'cap.set')).toEqual({ cap: n })
    expect(call('飯店三千', 'cap.set')).toBeUndefined(); expect((await say('預算還剩多少')).preview).toBeUndefined()
  })
  it('缺的一次只問一件，可以跳過', () => {
    expect(askNext(blank)!.id).toBe('where'); expect(askNext(blank, ['where'])!.id).toBe('people'); expect(askNext(blank, ['where', 'people', 'when', 'cap'])).toBeNull(); expect(askNext(base)).toBeNull()
  })
})

describe('第一次用的人真的會說的話', () => {
  const said = (x: string) => fill(x, createTrip({}, ctx()), '2027-01-01T08:00')
  const of = (x: string, name: string) => said(x).calls.find((c) => c.name === name)?.input as Record<string, unknown> | undefined
  it('帶爸媽和兩個小孩去冲绳，九月，兩個星期', () => {
    const x = '我們夫妻帶爸媽和兩個小孩去冲绳海邊，九月，兩個星期，預算十萬'
    expect(of(x, 'trip.setBasics')).toMatchObject({ elder: 2, kid: 2, month: 9, days: 14 }); expect(JSON.stringify(said(x).calls)).toContain('沖繩'); expect(of(x, 'cap.set')).toEqual({ cap: 100000 })
  })
  it('法國還沒有資料，排進路線並說清楚', () => {
    const r = said('想去法國和瑞士十天'); expect(JSON.stringify(r.calls)).toContain('法國'); expect(r.notes.join()).toContain('還沒有資料')
  })
})
describe('再走一次找到的', () => {
  const on = (x: string) => { let t = createTrip({}, ctx()); for (const c of fill(x, t, '2027-01-01T08:00').calls) t = execute(t, c.name, c.input, ctx()).trip; return t }
  it.each([['去沖繩玩五天', 5, 1], ['去東京3天', 3, 1], ['東京三天、京都兩天', 5, 2], ['東京三晚、京都兩晚', 6, 2], ['去法國巴黎玩七天', 7, 1]])('「%s」是 %i 天 %i 站', (x, days, stops) => { const t = on(x); expect([t.days, t.stops.length]).toEqual([days, stops]) })
  it('兩大兩小，爸爸會暈車，還是四個人，暈車要說聽到了', () => {
    const x = '去台南三天，兩大兩小，爸爸會暈車'; expect(on(x).members).toHaveLength(4); expect(fill(x, createTrip({}, ctx()), '2027-01-01T08:00').notes.join()).toContain('暈車')
    const y = on('去台南三天，兩大兩小、一個長輩，媽媽會暈車，小的要推車')
    expect(y.members.filter((m) => m.guessed?.length).map((m) => [m.name, m.guessed])).toEqual([['媽媽', ['走不久', '會暈車']], ['小孩 1', ['要午睡', '要推車']], ['小孩 2', ['要午睡']]])
    expect(fill('帶爸媽和兩個小孩去台南，小的要午睡，媽媽走不久', createTrip({}, ctx()), '2027-01-01T08:00').notes).toEqual([])
    expect(fill('爸爸會暈車，女兒三歲要午睡', createTrip({}, ctx()), '2027-01-01T08:00').calls).toEqual([])
    expect(on('去台南三天，兩大兩小，帶爸媽').members).toHaveLength(6); expect(saidPeople('兩個人去台南', createTrip({}, ctx()), '2027-01-01T08:00')).toBe(true)
  })
  it('先說法國，再說巴黎，是同一站', () => { const t = execute(on('想去法國七天'), 'stops.add', { place: 'other', name: '巴黎' }, ctx()).trip; expect(t.stops.map((s) => s.name)).toEqual(['巴黎']) })
})
