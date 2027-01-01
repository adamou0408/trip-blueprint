import { describe, expect, it } from 'vitest'
import { ActionError, catalog, createTrip, execute, upgrade, type Ctx } from '../src/core/actions'
import { boardError, pickOf } from '../src/core/best'
import { EXAMPLES, playExample } from '../src/core/examples'
import { savings, WAYS, wayOf, type SavingView } from '../src/core/saving'
import type { Role, SavingWay, Trip, Via } from '../src/core/types'

let n = 0
const ctx = (via: Via = 'screen', role: Role = 'planner'): Ctx => ({ actor: { id: 'me', name: '我', role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const code = (f: () => unknown) => { try { f() } catch (e) { return (e as ActionError).code } return 'ok' }
const view = (t: Trip, via: Via = 'screen') => execute(t, 'saving.list', {}, ctx(via)).result as SavingView
const way = (t: Trip, w: SavingWay) => savings(t, '2027-01-01').find((x) => x.way === w)!
const adopt = (t: Trip, w: SavingWay) => run(t, 'saving.adopt', { id: way(t, w).id })
const strip = ({ log: _l, version: _v, ...t }: Trip) => t
const trip = (place: string, name: string, nights: number, start = '', people: object = { adult: 2 }) => { const t = run(run(createTrip({}, ctx()), 'trip.setBasics', people), 'stops.set', { stops: [{ place, name, nights }] }); return start ? run(t, 'trip.setStart', { start }) : t }
// 2027-03-05 是星期五，住兩晚碰到一個週六
const osaka = trip('japan', '大阪', 2, '2027-03-05'), home = trip('taiwan', '台南', 2, '2027-03-05', { adult: 2, elder: 1, kid: 1 })

describe('主動省錢建議', () => {
  it('五種省法每次都看過，只推薦一個，查到的都有來源', () => {
    for (const t of [osaka, home, trip('japan', '東京', 5), trip('italy', '羅馬', 8, '2027-05-01'), ...EXAMPLES.map((e) => playExample(e.id, ctx()))]) {
      const { board } = view(t)
      expect(board.options.map((o) => wayOf(o.id)).sort()).toEqual(Object.keys(WAYS).sort()); expect(boardError(board)).toBeNull()
      expect(board.options.every((o) => o.why.length > 0 && o.why.length <= 80 && (!o.save || (o.save[0] >= 0 && o.save[0] <= o.save[1])))).toBe(true)
    }
  })
  it('還沒有資料的城市不猜金額，直接說先不估', () => {
    const t = trip('other', '巴黎', 5, '2027-05-01'), v = view(t)
    expect(t.costs.stay).toBeUndefined(); expect(v.board.options.every((o) => o.save === null)).toBe(true); expect(boardError(v.board)).toBeNull()
    expect(v.note).toBe('巴黎還沒有價格資料，能省多少先不估'); expect(view(osaka).note).toBe('')
    expect(view(trip('japan', '那霸', 2, '2027-03-05')).note).toContain('整體的花費，當地可能不一樣')
  })
  it('換日期：避開週六晚上，金額不超過住宿估計；會多請假就說', () => {
    const x = way(osaka, 'date'), t = adopt(osaka, 'date')
    expect(x.plus[0]).toBe('少住 1 個週六晚上'); expect(x.save![1]).toBeLessThan(osaka.costs.stay!.range[1]); expect(x.minus.join()).toContain('請')
    expect(t.start).toBe(x.ref); expect(way(t, 'date').no).toBe('已經採用了')
  })
  it('換日期不會碰上新的連假、錯過節慶、撞到公休，訂好了就不建議', () => {
    const t = trip('taiwan', '台南', 2, '2027-04-09'), x = way(t, 'date'); expect(x.ref > '2027-04-06').toBe(true)
    const fest = trip('taiwan', '平溪', 1, '2027-02-20'); expect(way(fest, 'date').no).not.toBe('')
    let shut = run(run(osaka, 'spot.add', { name: '城堡', kind: 'must', closed: [0, 1, 2, 3, 4] }), 'plan.scaffold')
    shut = run(shut, 'item.add', { day: shut.plan[1]!.id, time: '10:00', title: '城堡' }); const y = way(shut, 'date')
    if (!y.no) expect([5, 6]).toContain((new Date(`${y.ref}T00:00:00Z`).getUTCDay() + 1) % 7)
    expect(way(run(osaka, 'cost.set', { key: 'stay', low: 9000, status: 'booked' }), 'date').no).toContain('訂好')
  })
  it('換住宿：真的價格才算進省下的錢，示範的不算', () => {
    const slot = `stay-${osaka.stops[0]!.id}`, add = (t: Trip, title: string, price: number, x: object = {}) => run(t, 'offer.add', { slot, title, price, ...x })
    const real = add(add(osaka, 'A', 9000, { pick: true }), 'B', 6000, { url: 'https://example.com/b' }), x = way(real, 'stay'); expect([x.save, x.known]).toEqual([[3000, 3000], 'checked'])
    const t = adopt(real, 'stay'); expect([view(t).total, t.offers.find((o) => o.title === 'B')!.state]).toEqual([[3000, 3000], 'picked'])
    expect(view(run(t, 'offer.pick', { id: t.offers.find((o) => o.title === 'A')!.id })).total).toBeNull()
    const sim = add(add(osaka, 'A', 9000, { pick: true, sim: true }), 'B', 100, { sim: true }); expect(pickOf(view(sim).board)!.id).not.toContain('stay'); expect(view(adopt(sim, 'stay')).total).toBeNull()
    expect(way(trip('japan', '東京', 5), 'stay').name).toContain('北區')
  })
  it('交通票券：東京照住幾晚選張數；主要不搭地鐵就不推薦；台灣看高鐵早鳥的期限', () => {
    const t = trip('japan', '東京', 3, '2027-03-05'), x = way(t, 'pass')
    // 兩個大人：一天 4 到 6 趟，三天票 2,000 日圓
    expect(x.save).toEqual([100, 700]); expect(adopt(t, 'pass').deadlines[0]).toMatchObject({ date: '2027-03-05', title: '東京買東京地鐵 24／48／72 小時券' })
    expect(way(home, 'pass').save).toBeNull(); expect(adopt(home, 'pass').deadlines[0]!.date).toBe('2027-02-28')
    expect(way(run(home, 'trip.setStart', { start: '2027-01-05' }), 'pass').no).toContain('來不及'); expect(way(run(home, 'groups.set', { groups: ['drive'] }), 'pass').no).toContain('開車')
  })
  it('敬老票只給台灣的長輩；查不到的就說查不到', () => {
    expect(way(home, 'ticket').save![1]).toBeGreaterThan(0); expect(way(osaka, 'ticket').no).toContain('還沒查到'); expect(way(run(home, 'trip.setPassport', { passport: '日本' }), 'ticket').no).not.toBe('')
  })
  it('採用每一種都能一步復原，不動景點、願望和要確認的事', () => {
    const t = run(run(run(home, 'hope.add', { text: '看夕陽', level: 'must' }), 'spot.add', { name: '古堡', kind: 'must' }), 'plan.scaffold'), lunch = run(t, 'item.add', { day: t.plan[1]!.id, time: '12:00', title: '午餐' })
    const slot = `stay-${t.stops[0]!.id}`, full = run(run(lunch, 'offer.add', { slot, title: 'A', price: 9000, pick: true }), 'offer.add', { slot, title: 'B', price: 6000 })
    for (const w of Object.keys(WAYS) as SavingWay[]) {
      const ok = adopt(full, w)
      expect([w, ok.saved.length, ok.hopes, ok.spots, ok.checks, ok.plan.map((d) => d.items.map((i) => i.title))]).toEqual([w, 1, full.hopes, full.spots, full.checks, full.plan.map((d) => d.items.map((i) => i.title))])
      expect([w, strip(run(ok, 'trip.undo'))]).toEqual([w, strip(full)])
    }
  })
  it('換了日期，舊的提醒不算省到；再採用一次不會重複', () => {
    const a = adopt(home, 'ticket'), b = run(a, 'trip.setStart', { start: '2027-03-12' }); expect([view(a).got.length, view(b).got.length]).toEqual([1, 0])
    const c = adopt(b, 'ticket'); expect([c.deadlines.length, c.saved.length, c.deadlines[0]!.date]).toEqual([1, 1, '2027-03-12'])
  })
  it('AI 看到的一樣，但不能採用；看的人、定案後的家人也不行；看過之後變了要重看', () => {
    const id = pickOf(view(home).board)!.id
    expect(view(home, 'ai')).toEqual(view(home)); expect(catalog('planner').some((a) => a.name === 'saving.adopt')).toBe(false)
    expect(code(() => run(home, 'saving.adopt', { id }, ctx('ai')))).toBe('unknown'); expect(code(() => run(home, 'saving.adopt', { id }, ctx('screen', 'viewer')))).toBe('forbidden')
    expect(code(() => run(run(run(home, 'plan.scaffold'), 'trip.settle', { done: true }), 'saving.adopt', { id }, ctx('screen', 'companion')))).toBe('forbidden')
    expect(code(() => run(home, 'saving.adopt', { id: 'date:2020-01-01' }))).toBe('stale')
    const { saved: _s, ...old } = home; expect(upgrade(old as Trip).saved).toEqual([])
  })
})
