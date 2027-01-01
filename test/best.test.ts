import { describe, expect, it } from 'vitest'
import { ActionError, createTrip, execute, upgrade, type Ctx } from '../src/core/actions'
import { boardError, recommend, type Board, type Scored } from '../src/core/best'
import { RIDES, rideTopics } from '../src/core/ride'
import { bestOf } from '../src/core/topics'
import type { Role, Trip, Via } from '../src/core/types'

let n = 0
const ctx = (via: Via = 'screen', role: Role = 'planner'): Ctx => ({ actor: { id: 'me', name: '我', role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const fail = (f: () => unknown) => { try { f() } catch (e) { return `${(e as ActionError).code}：${(e as Error).message}` } return 'ok' }
const one = (id: string, score: number, o: Partial<Scored> = {}): Scored => ({ id, name: id, no: '', price: null, mins: null, known: 'none', marks: [], score, plus: [], minus: [], ...o })
const base = run(run(createTrip({}, ctx()), 'trip.setBasics', { days: 6 }), 'stops.set', { stops: [{ place: 'japan', name: '東京', nights: 3 }, { place: 'japan', name: '京都', nights: 2 }] })
const topics = rideTopics(base), src = { title: '官網', url: 'https://example.com/a', checkedAt: '2027-01-01' }
const full = (topic: string, pick = 'metro'): Board => recommend(topic, RIDES.map(([id, name]) => one(id, id === pick ? 9 : 1, { name, ...(id === 'rent' ? { no: '沒有人能開車' } : {}) })))

describe('全部看過，只推薦一個', () => {
  it('挑最適合的；不行的再高分也不選，每個沒選的都有原因', () => {
    const b = recommend('x', [one('a', 1, { minus: ['比較慢'] }), one('b', 5, { plus: ['不用轉車', '便宜', '第三點'] }), one('c', 99, { no: '沒有駕照' }), one('d', 2)])
    expect(b.pick).toBe('b'); expect(b.options.map((o) => [o.id, o.why])).toEqual([['b', '不用轉車，便宜'], ['d', '也可以，b更合適'], ['a', '比較慢'], ['c', '沒有駕照']])
    expect(recommend('x', [one('a', 1, { no: '不行' })]).pick).toBe('')
  })
  it('漏看一種、推薦不行的、寫查到卻沒來源，都不收', () => {
    const t = topics[0]!.id, b = full(t), set = (x: Board) => fail(() => run(base, 'best.set', { boards: [x] }))
    expect(set(b)).toBe('ok')
    expect(set({ ...b, options: b.options.filter((o) => o.id !== 'bus') })).toContain('還沒看過：公車')
    expect(set({ ...b, pick: 'rent' })).toContain('不行'); expect(set({ ...b, pick: '' })).toContain('要推薦一個'); expect(set({ ...b, topic: 'ride:nope' })).toContain('這趟沒有')
    const said = (o: object) => boardError({ ...b, options: b.options.map((x, i) => (i ? x : { ...x, ...o })) })
    expect(said({ marks: [{ text: '十分鐘一班', known: 'checked' }] })).toContain('來源'); expect(said({ marks: [{ text: '十分鐘一班', known: 'checked', src }] })).toBeNull(); expect(said({ known: 'checked', price: [1, 2] })).toContain('來源')
  })
  it('採用、換一個都能復原；不行的要人說還是要選；人或路線變了就要重看', () => {
    const id = topics[0]!.id, a = run(base, 'best.set', { boards: topics.map((x) => full(x.id)) }), b = run(a, 'best.pick', { topic: id, id: 'bus' })
    expect([a.best[id]!.pick, b.best[id]!.pick, b.best[id]!.mine]).toEqual(['metro', 'bus', true])
    expect(run(b, 'trip.undo').best).toEqual(a.best); expect(run(a, 'trip.undo').best).toEqual({})
    expect(fail(() => run(a, 'best.pick', { topic: id, id: 'rent' }))).toContain('blocked'); expect(run(a, 'best.pick', { topic: id, id: 'rent', sure: true }).best[id]!.pick).toBe('rent')
    expect(bestOf(a, id)).not.toBeNull(); expect(bestOf(run(a, 'trip.setBasics', { elder: 1 }), id)).toBeNull()
  })
  it('AI 不能直接改，看的人也不行；舊存檔打得開', () => {
    const input = { boards: [full(topics[0]!.id)] }
    expect(fail(() => run(base, 'best.set', input, ctx('ai')))).toContain('confirm'); expect(fail(() => run(base, 'best.set', input, ctx('screen', 'viewer')))).toContain('forbidden')
    const { best: _b, ...old } = base; expect(upgrade(old as Trip).best).toEqual({})
  })
})
