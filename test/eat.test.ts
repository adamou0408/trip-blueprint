import { describe, expect, it } from 'vitest'
import { ActionError, createTrip, execute, upgrade, type Ctx } from '../src/core/actions'
import { pickOf } from '../src/core/best'
import { dinersOf, fillEat, mealBoard, mealField, mealOf, mealsOf, mealTrouble, pickedOf, type EatAdd } from '../src/core/eat'
import { fillDrafts } from '../src/core/helper'
import { shareOf } from '../src/core/share'
import { specOf } from '../src/core/spec'
import type { Role, Trip, Via } from '../src/core/types'

let n = 0
const ctx = (via: Via = 'screen', role: Role = 'planner'): Ctx => ({ actor: { id: 'me', name: '我', role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const fail = (f: () => unknown) => { try { f() } catch (e) { return `${(e as ActionError).code}：${(e as Error).message}` } return 'ok' }
const strip = ({ log: _l, version: _v, ...t }: Trip) => t
let base = run(run(createTrip({}, ctx()), 'trip.setBasics', { days: 4, kid: 1 }), 'stops.set', { stops: [{ place: 'taiwan', name: '台南', nights: 3 }] })
// 2027-07-02 是星期五，第二天是星期六
base = run(run(base, 'trip.setStart', { start: '2027-07-02' }), 'plan.scaffold')
const lunch = (t: Trip) => mealsOf(t).find((m) => m.n === 1 && m.name === '午餐')!, id = lunch(base).item.id
const need = (t: Trip, ...needs: string[]) => run(t, 'member.update', { member: t.members[0]!.id, needs })
const eat = (title: string, o: Partial<EatAdd> = {}): EatAdd => ({ item: id, title, kind: 'sit', price: [600, 800], walk: 5, hours: [['11:00', '14:00']], closed: [], reserve: 'no', kid: 'yes', elder: 'yes', ...o })
const board = (t: Trip, list: EatAdd[]) => mealBoard(t, lunch(t), list.map((x) => fillEat(t, x)))
const best = (t: Trip, list: EatAdd[]) => pickOf(board(t, list))?.name ?? null
const why = (t: Trip, list: EatAdd[], name: string) => board(t, list).options.find((o) => o.name === name)!
const src = [{ title: '店家官網', url: 'https://example.com/menu', checkedAt: '2026-12-30' }]
const submit = (t: Trip, list: EatAdd[], via: Via = 'ai', sources: unknown[] = src) => run(t, 'draft.submit', { drafts: [{ field: mealField(id), title: '午餐', options: list.map((x) => ({ label: x.title, calls: [{ name: 'eat.add', input: x }], sources })) }] }, ctx(via))

describe('每一餐推薦一家', () => {
  it('還沒決定吃什麼的才推薦，人選好的不動', () => {
    expect(['午餐', '附近吃晚餐', '早餐、退房', '午餐：麵店', '夜市晚餐', '漁港午餐', '美術館'].map((title) => mealOf({ title }))).toEqual(['午餐', '晚餐', '早餐', '午餐', null, null, null])
  })
  it('過敏只認寫清楚的，沒寫對什麼就說沒寫清楚；花粉和藥物無關吃飯', () => {
    const d = (...x: string[]) => { const r = dinersOf(need(base, ...x)); return [r.avoid, r.vague, r.veg] }
    expect([d('會過敏'), d('對花生過敏', '會過敏'), d('乳糖不耐'), d('花粉過敏'), d('不吃牛'), d('蛋奶素')]).toEqual([[[], true, false], [['花生'], false, false], [['乳糖'], false, false], [[], false, false], [['牛'], false, false], [[], false, true]])
  })
  it('會過敏的避不開就不推薦；沒查到不算沒問題，排在查到能避開的後面', () => {
    const t = need(base, '花生過敏'), no = eat('近的', { walk: 1, price: [100, 100], avoid: { 花生: 'no' } }), un = eat('沒寫的', { walk: 1, price: [200, 200] }), ok = eat('能避開的', { walk: 9, avoid: { 花生: 'yes' } })
    expect(best(base, [no, un, ok])).toBe('近的'); expect(best(t, [no, un, ok])).toBe('能避開的')
    expect(why(t, [no, un, ok], '近的').no).toBe('避不開花生'); expect(why(t, [no, un, ok], '沒寫的').why).toContain('花生能不能避開，沒查到')
    expect(board(t, [no, un]).unknown).toContain('能不能避開花生'); expect(board(t, [no]).pick).toBe(''); expect(board(need(base, '會過敏'), [ok]).ask).toEqual(['過敏的東西能不能避開'])
  })
  it('素食、公休、沒開都是硬性不行', () => {
    expect(best(need(base, '吃素'), [eat('肉店', { walk: 1, veg: 'no' }), eat('素食店', { veg: 'yes' })])).toBe('素食店')
    const list = [eat('週六休', { walk: 1, closed: [6] }), eat('只有晚上', { walk: 1, hours: [['17:00', '01:00']] }), eat('有開的', { walk: 12 })]
    expect([best(base, list), why(base, list, '週六休').no, why(base, list, '只有晚上').no]).toEqual(['有開的', '星期六沒開', '12:00 沒開'])
    expect(board(base, [eat('不知道', { hours: null })]).unknown).toEqual(['營業時間'])
  })
  it('一樣好就選近的、便宜的；超商趕時間才用；帶小孩不推薦沒位子的；每個沒選的都有原因', () => {
    const list = [eat('剛好'), eat('遠的', { walk: 25 }), eat('貴的', { price: [2400, 3000] }), eat('超商', { kind: 'store', walk: 2, price: [300, 400] }), eat('站著吃', { walk: 2, kid: 'no' })], b = board(base, list)
    expect(pickOf(b)!.name).toBe('剛好'); expect(b.options.slice(1).every((o) => o.why && !o.no)).toBe(true)
    expect([why(base, list, '遠的').why, why(base, list, '貴的').why, why(base, list, '超商').why]).toEqual([expect.stringContaining('25 分鐘'), expect.stringContaining('貴'), '趕時間再用'])
  })
  it('採用後名字寫進行程，要訂位的進準備，第二名當備案，其他留著；一步就能復原', () => {
    const t = submit(base, [eat('小館', { reserve: 'need' }), eat('第二家', { walk: 15 })]), ok = run(t, 'draft.accept', { picks: [{ id: t.drafts[0]!.id, options: [0] }] }), i = lunch(ok).item
    expect([i.title, i.prep, i.backup, i.cost.food, ok.eats.map((e) => e.state), ok.decisions.length]).toEqual(['午餐：小館', ['訂位：小館，3 人'], '午餐：第二家', 800, ['idea', 'picked'], base.decisions.length])
    expect(pickedOf(ok, id)).toMatchObject({ checkedAt: '2026-12-30', url: 'https://example.com/menu' }); expect(ok.steps.daily).toEqual(t.steps.daily)
    expect(specOf(ok).find((f) => f.id === mealField(id))!.state).toBe('settled'); expect(strip(run(ok, 'trip.undo'))).toEqual(strip(t))
    // 換一家：只收回之前加的，人自己寫的留著
    const mine = run(ok, 'item.update', { id, prep: [...i.prep, '帶水'] }), two = run(mine, 'eat.pick', { id: mine.eats.find((e) => e.title === '第二家')!.id })
    expect([lunch(two).item.title, lunch(two).item.prep, lunch(two).item.cost.food]).toEqual(['午餐：第二家', ['帶水'], 800])
    const none = run(two, 'eat.drop', { id: pickedOf(two, id)!.id }); expect([lunch(none).item.title, lunch(none).item.cost]).toEqual(['午餐', {}])
  })
  it('加、選、拿掉都能完整復原', () => {
    const a = run(run(base, 'eat.add', { ...eat('小館', { reserve: 'need' }), pick: true }), 'eat.add', eat('第二家')), by = (x: string) => a.eats.find((e) => e.title === x)!.id
    for (const [name, input] of [['eat.add', { ...eat('第三家'), pick: true }], ['eat.pick', { id: by('第二家') }], ['eat.drop', { id: by('小館') }], ['item.remove', { id }], ['item.update', { id, title: '野餐' }]] as const) expect([name, strip(run(run(a, name, input), 'trip.undo'))]).toEqual([name, strip(a)])
  })
  it('不合的要人說還是要選；選好後補了過敏、改了日期會說要換；餐拿掉就一起收掉', () => {
    const t = run(base, 'eat.add', { ...eat('週六休', { closed: [6] }) }), e = t.eats[0]!.id
    expect(fail(() => run(t, 'eat.pick', { id: e }))).toContain('blocked'); expect(pickedOf(run(t, 'eat.pick', { id: e, sure: true }), id)).toBeTruthy()
    const ok = run(base, 'eat.add', { ...eat('小館', { closed: [0], avoid: { 花生: 'no' } }), pick: true }), bad = (x: Trip) => mealTrouble(x, lunch(x), pickedOf(x, id)!)
    expect([bad(ok), bad(need(ok, '花生過敏')), bad(run(ok, 'trip.setStart', { start: '2027-07-03' }))]).toEqual([[], ['避不開花生'], ['星期日沒開']])
    expect(run(ok, 'item.remove', { id }).eats).toEqual([]); expect(pickedOf(run(ok, 'item.update', { id, title: '野餐' }), id)).toBeUndefined()
  })
  it('沒附來源、填到別餐不收；AI 不能自己選，看的人也不行；沒有 AI 也能自己寫一家', () => {
    expect(fail(() => submit(base, [eat('小館')], 'ai', []))).toContain('來源'); expect(fail(() => submit(base, [eat('小館', { item: 'x' })]))).toContain('不能用')
    expect(fail(() => run(base, 'eat.add', eat('小館'), ctx('ai')))).toContain('confirm'); expect(fail(() => run(base, 'eat.add', eat('小館'), ctx('screen', 'viewer')))).toContain('forbidden')
    expect(lunch(run(base, 'eat.add', { item: id, title: '自己找的店', pick: true })).item.title).toBe('午餐：自己找的店')
  })
  it('示範的店每一餐都有，價格不進花費，過敏一律說沒查到', () => {
    const t = need(base, '花生過敏'), d = fillDrafts(t).filter((x) => x.field.startsWith('meal:'))
    expect(d.length).toBe(mealsOf(t).length); expect(d.every((x) => x.options.length > 2 && x.options.every((o) => !('avoid' in (o.calls[0]!.input as object))))).toBe(true)
    const s = run(t, 'draft.submit', { drafts: d }), ok = run(s, 'draft.accept', { picks: s.drafts.map((x) => ({ id: x.id, options: [0] })) })
    expect(ok.eats.every((e) => e.sim)).toBe(true); expect(ok.plan.flatMap((x) => x.items).every((i) => !i.cost.food)).toBe(true); expect(lunch(ok).item.prep.some((p) => p.startsWith('先問：'))).toBe(true)
  })
  it('分享不帶出誰不能吃什麼；舊存檔打得開', () => {
    const t = run(need(base, '花生過敏'), 'eat.add', { ...eat('小館'), pick: true }); expect(lunch(t).item.onDay).toContain('點餐先說：不能吃花生')
    const x = JSON.stringify(shareOf(t, true)); expect(x).toContain('小館'); expect(x).not.toContain('花生')
    const { eats: _e, ...old } = base; expect(upgrade(old as Trip).eats).toEqual([])
  })
})
