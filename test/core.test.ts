import { describe, expect, it } from 'vitest'
import { ACTIONS, ActionError, blockers, catalog, confirm, createTrip, execute, preview, type Ctx } from '../src/core/actions'
import { compare, estimate } from '../src/core/estimate'
import { EXAMPLES, playExample } from '../src/core/examples'
import { hints, hopeList, unplaced } from '../src/core/hopes'
import { budget, statusOf } from '../src/core/status'
import { openChecks } from '../src/core/template'
import type { Role, Trip, Via } from '../src/core/types'

const ctx = (role: Role = 'planner', via: Via = 'screen', id = 'me'): Ctx => {
  let n = 0
  return { actor: { id, name: role, role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `${role}${via}${++n}${Math.random().toString(36).slice(2, 6)}` }
}
const P = ctx()
const run = (t: Trip, name: string, input: unknown = {}, c = P) => execute(t, name, input, c).trip
const code = (f: () => unknown) => { try { f() } catch (e) { return (e as ActionError).code } return 'ok' }
const strip = ({ log: _l, version: _v, ...t }: Trip) => t

describe('四趟虛構旅程', () => {
  for (const e of EXAMPLES) it(`${e.name}能走到出門前確認`, () => {
    const t = playExample(e.id, P)
    expect(statusOf(t).ready).toBe(true)
    expect(t.plan).toHaveLength(t.days)
    expect(budget(t).range[0]).toBeGreaterThan(0)
  })
  it('台灣和國外都有', () => expect(new Set(EXAMPLES.map((e) => e.stops[0]![0] === 'taiwan'))).toEqual(new Set([true, false])))
})

describe('兩個入口用同一套功能', () => {
  const base = playExample('osaka', P, 'daily')
  const calls = [{ name: 'trip.setBasics', input: { kid: 1 } }, { name: 'cap.set', input: { cap: 120000 } }]
  it('AI 預覽後確認，結果和畫面相同', () => {
    const byScreen = calls.reduce((t, c) => run(t, c.name, c.input), base)
    const ai = ctx('planner', 'ai')
    const byAi = confirm(base, preview(base, calls, ai), ai)
    expect(strip(byAi)).toEqual(strip(byScreen))
    expect(byAi.log.at(-1)!.via).toBe('ai')
  })
  it('預覽不會改到行程', () => { const before = structuredClone(base); preview(base, calls, ctx('planner', 'ai')); expect(base).toEqual(before) })
  it('AI 不能跳過確認', () => expect(code(() => run(base, 'cap.set', { cap: 1 }, ctx('planner', 'ai')))).toBe('confirm'))
  it('AI 叫不動只限人工的功能，清單裡也看不到', () => {
    expect(code(() => run(base, 'trip.export', {}, ctx('planner', 'ai')))).toBe('unknown')
    expect(catalog('planner').map((a) => a.name)).not.toContain('trip.export')
  })
  it('預覽後行程變了，要重新看過', () => {
    const ai = ctx('planner', 'ai'), p = preview(base, calls, ai)
    expect(code(() => confirm(run(base, 'trip.rename', { name: '改名' }), p, ai))).toBe('stale')
  })
  it('一批裡有一項不行就全部不做', () => expect(code(() => preview(base, [...calls, { name: 'item.remove', input: { id: 'x' } }], ctx('planner', 'ai')))).toBe('invalid'))
  it('AI 可以查現在狀況', () => expect((execute(base, 'trip.status', {}, ctx('viewer', 'ai')).result as any).done).toBe(5))
})

describe('權限', () => {
  const base = playExample('seaside', P, 'daily')
  for (const via of ['screen', 'ai'] as Via[]) for (const role of ['companion', 'viewer'] as Role[]) it(`${role} 從 ${via} 做不到沒有權限的事`, () => {
    const c = ctx(role, via)
    for (const [name, a] of Object.entries(ACTIONS)) {
      if (a.roles.includes(role)) continue
      const r = code(() => (via === 'ai' && a.level === 'write' ? preview(base, [{ name, input: {} }], c) : execute(base, name, {}, c)))
      expect([name, r]).toEqual([name, via === 'ai' && a.level === 'human' ? 'unknown' : 'forbidden'])
    }
    expect(catalog(role).every((a) => ACTIONS[a.name]!.roles.includes(role))).toBe(true)
  })
  it('家人只能投自己的票，可以提議', () => {
    const [a, b] = base.members
    const fam = ctx('companion', 'screen', a!.id)
    expect(code(() => run(base, 'place.vote', { member: b!.id, place: base.shortlist[0] }, fam))).toBe('forbidden')
    expect(run(base, 'proposal.add', { text: '想多玩一天' }, fam).proposals).toHaveLength(1)
  })
  it('奇怪的功能名稱不會執行', () => { for (const n of ['toString', '__proto__', 'constructor']) expect(code(() => run(base, n))).toBe('unknown') })
})

describe('安全感', () => {
  const full = playExample('osaka', P)
  it('改了前面，後面要重新確認', () => {
    const t = run(full, 'trip.setStart', { start: '2027-08-01' })
    expect(statusOf(t).recheck).toEqual(['日期與路線', '交通與住宿', '景點取捨', '每日行程', '出門前確認'])
    expect(t.steps.pick.status).toBe('done')
  })
  it('每一種修改都能完整復原', () => {
    const d = full.plan[0]!, i = d.items[0]!
    const edits: [string, unknown][] = [
      ['trip.setBasics', { days: 9, elder: 0 }], ['place.choose', { place: 'italy' }], ['item.update', { id: i.id, prep: ['新的'] }],
      ['item.useBackup', { id: i.id }], ['day.remove', { id: d.id }], ['day.swap', { a: d.id, b: full.plan[1]!.id }], ['groups.set', { groups: [] }],
      ['hope.add', { text: '看海', level: 'must' }], ['hope.update', { id: full.hopes[0]!.id, level: 'ref' }], ['hope.pick', { id: full.hopes[0]!.id, name: '新景點' }], ['hope.remove', { id: full.hopes[0]!.id }],
      ['check.set', { id: 'pick.1', done: false }], ['stops.set', { stops: [{ place: 'japan', name: '東京', nights: 2 }] }],
    ]
    for (const [name, input] of edits) {
      const back = run(run(full, name, input), 'trip.undo')
      expect([name, strip(back)]).toEqual([name, strip(full)])
    }
  })
  it('連續復原會一步一步往回，紀錄只增加', () => {
    let t = run(run(full, 'trip.rename', { name: 'A' }), 'trip.rename', { name: 'B' })
    t = run(run(t, 'trip.undo'), 'trip.undo')
    expect(t.name).toBe(full.name)
    expect(t.log).toHaveLength(full.log.length + 4)
  })
  it('沒勾完不能確認，可以略過並記得', () => {
    let t = run(createTrip({}, P), 'place.choose', { place: 'japan' })
    expect(code(() => run(t, 'station.confirm', { station: 'pick' }))).toBe('blocked')
    t = run(t, 'station.skip', { station: 'pick' })
    expect(statusOf(t).skipped).toEqual(['挑國家'])
    expect(blockers(t, 'ready').join()).toContain('前面還有')
  })
  it('改了準備事項，舊的勾會清掉', () => {
    const i = full.plan[0]!.items[0]!
    expect(openChecks(run(full, 'item.update', { id: i.id, prep: ['新的'] }), 'ready').map((c) => c.text)).toEqual(['新的'])
  })
})

describe('許願和參考來源', () => {
  const base = playExample('seaside', P, 'daily')
  const add = (t: Trip, input: object, c = P) => run(t, 'hope.add', input, c)
  const last = (t: Trip) => hopeList(t).at(-1)!
  it('一句話、連結、截圖都收，自己分得出來', () => {
    expect(last(add(base, { text: '想看夕陽' })).kind).toBe('hint')
    expect(last(add(base, { text: '參考這個 https://example.com/a?b=1，很棒' }))).toMatchObject({ kind: 'link', url: 'https://example.com/a?b=1' })
    expect(last(add(base, { shot: 'abc' })).kind).toBe('shot')
    expect(last(add(base, { text: 'javascript:alert(1)' })).url).toBe('')
    expect(code(() => add(base, {}))).toBe('invalid')
  })
  it('貼上的行程切成可以點的名字', () => {
    expect(hints(last(add(base, { text: 'Day 1：老街、燈塔\n2. 市集 → 101 大樓\n10:30 看海 https://example.com/x' })))).toEqual(['老街', '燈塔', '市集', '101 大樓', '10:30 看海'])
  })
  it('「一定要」沒排進去就不能確認每日行程，排了就可以', () => {
    let t = add(base, { text: '看螢火蟲', level: 'must' })
    expect(blockers(t, 'daily').join()).toContain('一定要')
    expect(unplaced(t)).toContainEqual({ name: '看螢火蟲', must: true })
    t = run(t, 'item.add', { day: t.plan[0]!.id, time: '19:00', title: '看螢火蟲' })
    expect(last(t).state).toBe('placed')
    expect(blockers(t, 'daily').join()).not.toContain('一定要')
  })
  it('從參考挑出的景點記得來源，全部排進去才算滿足', () => {
    let t = add(base, { text: 'https://example.com', level: 'must' })
    const id = last(t).id
    t = run(run(t, 'hope.pick', { id, name: '甲地' }), 'hope.pick', { id, name: '乙地' })
    expect(t.spots.filter((s) => s.from === id && s.kind === 'must')).toHaveLength(2)
    t = run(t, 'item.add', { day: t.plan[0]!.id, time: '19:00', title: '甲地' })
    expect(last(t).state).toBe('picked')
    expect(last(run(t, 'hope.update', { id, done: true })).state).toBe('placed')
  })
  it('確認後才加「一定要」，每日行程要重新確認', () => {
    const t = add(playExample('seaside', P), { text: '看螢火蟲', level: 'must' })
    expect(t.steps.daily.status).toBe('recheck')
    expect(t.steps.sights.status).toBe('done')
  })
  it('家人可以許願，重要程度由規劃者決定', () => {
    const fam = ctx('companion')
    expect(last(add(base, { text: '吃冰' }, fam)).level).toBe('want')
    expect(code(() => add(base, { text: '吃冰', level: 'must' }, fam))).toBe('forbidden')
  })
})

describe('預算區間', () => {
  const members = playExample('osaka', P, 'pick').members
  it('沒有資料就不估', () => expect(estimate([{ place: 'hongkong', days: 3 }], members)).toBeNull())
  it('橙色警示不進前三名', () => {
    for (const wish of ['city', 'nature', 'sea'] as const) for (const days of [2, 5, 12])
      expect(compare(members, days, wish, null).slice(0, 3).every((c) => c.place.safety !== 'orange')).toBe(true)
  })
  it('訂好後區間變窄，已訂的金額不被重算', () => {
    let t = playExample('osaka', P, 'pick')
    const w = (x: Trip) => budget(x).range[1] - budget(x).range[0]
    const before = w(t)
    t = run(t, 'cost.set', { key: 'move', low: 80000, status: 'booked' })
    expect(w(t)).toBeLessThan(before)
    expect(run(t, 'trip.setBasics', { days: 9 }).costs.move!.range).toEqual([80000, 80000])
  })
})

describe('先排一版', () => {
  for (const days of [1, 2, 3, 12]) it(`${days} 天剛好排滿`, () => {
    const t = run(run(run(createTrip({}, P), 'trip.setBasics', { days }), 'place.choose', { place: 'taiwan' }), 'plan.scaffold')
    expect(t.plan).toHaveLength(days)
  })
  it('只補缺的天，已排好的不動', () => {
    let t = run(run(run(createTrip({}, P), 'trip.setBasics', { days: 4 }), 'place.choose', { place: 'japan' }), 'plan.scaffold')
    const ids = t.plan.map((d) => d.id)
    t = run(run(t, 'trip.setBasics', { days: 6 }), 'plan.scaffold')
    expect(t.plan).toHaveLength(6)
    expect(ids.every((id) => t.plan.some((d) => d.id === id))).toBe(true)
    expect(t.plan.at(-1)!.id).toBe(ids.at(-1))
  })
})
