import { describe, expect, it } from 'vitest'
import { ActionError, blockers, catalog, createTrip, execute, type Ctx } from '../src/core/actions'
import { openSlots, suggested } from '../src/core/book'
import { compare } from '../src/core/estimate'
import { glance } from '../src/core/glance'
import { fillDrafts } from '../src/core/helper'
import { plansFor } from '../src/core/planb'
import { bareStops, review } from '../src/core/review'
import { savings } from '../src/core/saving'
import { shareOf } from '../src/core/share'
import { asideOf, oneWish, pickOut } from '../src/core/sort'
import type { Role, Trip } from '../src/core/types'

let n = 0
const ctx = (role: Role = 'planner'): Ctx => ({ actor: { id: role, name: role, role }, via: 'screen', now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const code = (f: () => unknown) => { try { f() } catch (e) { return (e as ActionError).code } return 'ok' }
const strip = ({ log: _l, version: _v, ...t }: Trip) => t
const trip = (people: object, stops: [string, string, number][], start = '2027-07-01') => run(run(run(createTrip({}, ctx()), 'trip.setBasics', people), 'stops.set', { stops: stops.map(([place, name, nights]) => ({ place, name, nights })) }), 'trip.setStart', { start })
const filled = (t: Trip) => run(t, 'draft.submit', { drafts: fillDrafts(t).filter((d) => d.field.startsWith('offer:')) })

describe('交通住宿一次照推薦', () => {
  const t = filled(trip({ adult: 2 }, [['italy', '羅馬', 3], ['italy', '佛羅倫斯', 3], ['italy', '威尼斯', 2]]))
  it('每一段都選好，一步復原；示範的還是示範', () => {
    const all = suggested(t), x = run(t, 'offer.takeAll')
    expect(all.length).toBe(openSlots(t).length); expect(openSlots(x)).toEqual([]); expect(suggested(x)).toEqual([])
    for (const s of all) expect(x.offers.find((o) => o.slot === s.slot.id && o.state === 'picked')?.title).toBe(s.name)
    expect(x.offers.filter((o) => o.slot.startsWith('stay') && o.state === 'picked').every((o) => o.sim)).toBe(true); expect(x.costs.stay?.status).toBe('estimate')
    expect(strip(run(x, 'trip.undo'))).toEqual(strip(t)); expect(code(() => run(x, 'offer.takeAll'))).toBe('invalid')
  })
  it('沒選就不能說好了，可以先跳過；選過、訂好的不動；AI 不能自己採用', () => {
    expect(blockers(t, 'book')[0]).toContain('段沒選'); expect(code(() => run(t, 'station.confirm', { station: 'book' }))).toBe('blocked'); expect(run(t, 'station.skip', { station: 'book' }).steps.book.status).toBe('skipped')
    expect(blockers(run(t, 'offer.takeAll'), 'book')).toEqual([])
    const s = openSlots(t)[1]!, mine = run(t, 'offer.add', { slot: s.id, title: '我找的', pick: true }), x = run(mine, 'offer.takeAll'); expect(x.offers.find((o) => o.slot === s.id && o.state !== 'idea')!.title).toBe('我找的')
    expect(catalog('planner').some((a) => JSON.stringify(a).includes('offer.takeAll'))).toBe(false); expect(code(() => run(t, 'offer.takeAll', {}, ctx('viewer')))).toBe('forbidden')
    expect(code(() => run({ ...t, settled: { at: '', by: '' } as never }, 'offer.takeAll', {}, ctx('companion')))).toBe('forbidden')
  })
})
describe('沒有資料照實說', () => {
  const t = run(trip({ adult: 2 }, [['italy', '羅馬', 4]]), 'plan.scaffold')
  it('沒有景點的城市不編重點，也不說排得順', () => {
    expect(JSON.stringify(t.plan)).not.toMatch(/重點/); expect(t.plan.some((d) => d.title === '羅馬還沒有景點')).toBe(true); expect(bareStops(t)).toEqual([0]); expect(review(t).some((f) => f.kind === 'none' && f.text.includes('羅馬'))).toBe(true)
    expect(bareStops(run(t, 'spot.add', { name: '羅馬競技場', kind: 'must', near: '羅馬' }))).toEqual([])
  })
  it('分享版不露出還沒填的；換城市那天不編到了以後的時間', () => {
    expect(JSON.stringify(shareOf(t, true))).not.toContain('還沒有景點'); expect(shareOf(t, true).plan.some((d) => d.title === '自由活動')).toBe(true)
    const two = run(trip({ adult: 2 }, [['italy', '威尼斯', 2], ['dolomites', '多洛米蒂', 2]]), 'plan.scaffold'), day = two.plan.find((d) => d.title.startsWith('到多洛米蒂'))!; expect(day.items.some((i) => i.time > '10:00' && i.time < '20:00')).toBe(false); expect(day.note).toContain('還沒查')
  })
  it('旅途中下雨，沒決定去哪裡就不說「不去了」', () => {
    const plans = plansFor(t, '2027-07-02T08:00:00', 'rain'); expect(plans.length).toBeGreaterThan(0); expect(JSON.stringify(plans)).not.toContain('不去了')
    for (const p of plans) expect(strip(run(run(t, 'day.adapt', p.input), 'trip.undo'))).toEqual(strip(t))
  })
  it('黃燈只亮比一般多的，不會每個地方都亮', () => {
    const list = compare(trip({ adult: 2, elder: 2, kid: 2 }, [['japan', '沖繩', 4]])), mid = list.filter((c) => c.tone === 'mid').length
    expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(list.length / 2 + 1)
  })
})
describe('長輩小孩', () => {
  const fam = trip({ adult: 2, elder: 2, kid: 2 }, [['japan', '沖繩', 4]])
  const add = (t: Trip, names: string[]) => names.reduce((x, name) => run(x, 'spot.add', { name, kind: 'must', near: '沖繩' }), t)
  const pace = (t: Trip) => glance(shareOf(t, true)).pace, count = (t: Trip) => t.plan.flatMap((d) => d.items).length
  it('每天都兩個地方才算很滿；改法真的讓那天變少，景點還在清單', () => {
    const t = run(add(fam, ['甲館', '乙館', '丙館', '丁館', '戊館', '己館']), 'plan.scaffold'), f = review(t).find((x) => x.kind === 'full')!
    expect(pace(t)).toBe(3); expect(review(t)[0]!.kind).toBe('full'); expect(f.fix!.label).toContain('少去')
    const x = run(t, 'plan.fix', { ids: ['full'] }); expect(count(x)).toBeLessThan(count(t)); for (const d of x.plan) for (const s of x.spots) if (d.title.includes(s.name)) expect(d.items.some((i) => i.title === s.name)).toBe(true); expect(x.spots).toEqual(t.spots); expect(pace(x)).toBeLessThan(3); expect(review(x).some((y) => y.kind === 'full')).toBe(false)
    expect(strip(run(x, 'trip.undo'))).toEqual(strip(t))
  })
  it('只改標籤不算變輕鬆；一天一個地方本來就不算滿', () => {
    const t = run(add(fam, ['甲館', '乙館', '丙館', '丁館', '戊館', '己館']), 'plan.scaffold'), easy = t.plan.reduce((x, d) => (d.kind === 'main' ? run(x, 'day.update', { id: d.id, kind: 'easy' }) : x), t)
    expect(pace(easy)).toBe(3); expect(review(easy).some((f) => f.kind === 'full')).toBe(true)
    const one = run(add(fam, ['甲館', '乙館', '丙館']), 'plan.scaffold'); expect(pace(one)).toBe(2); expect(review(one).some((f) => f.kind === 'full')).toBe(false)
  })
  it('一定要的不會被建議拿掉', () => {
    let t = fam; for (const name of ['甲館', '乙館', '丙館', '丁館', '戊館', '己館']) t = run(run(t, 'hope.add', { text: name, level: 'must' }), 'spot.add', { name, kind: 'must', near: '沖繩' })
    expect(review(run(t, 'plan.scaffold')).find((x) => x.kind === 'full')).toMatchObject({ text: expect.stringContaining('長輩小孩') }); expect(review(run(t, 'plan.scaffold')).find((x) => x.kind === 'full')!.fix).toBeUndefined()
  })
  it('示範的價格不寫省多少；走不久的人不推薦住遠', () => {
    const at = (t: Trip) => savings(run(filled(t), 'offer.takeAll'), '2027-01-01').find((s) => s.way === 'stay')!
    const two = at(trip({ adult: 2 }, [['japan', '沖繩', 4]])); expect(two.save).toBeNull()
    const old = at(fam); expect(old.save).toBeNull(); expect(old.name.includes('遠一站') && !old.no).toBe(false)
  })
})
describe('括號裡的字', () => {
  it('留著當備註，不會弄丟也不會被切斷', () => {
    const w = oneWish('泡溫泉（阿嬤要無障礙，不要太燙）')!; expect(w.text).toBe('泡溫泉'); expect(asideOf(w.quote)).toBe('阿嬤要無障礙，不要太燙')
    const { list } = pickOut('第一天\n- 看海（虛構）\n- 去市集、水族館(要預約)'); expect(list.map((x) => [x.text, asideOf(x.quote)])).toEqual([['看海', '虛構'], ['市集', ''], ['水族館', '要預約']])
    expect(asideOf('3/5(五) 看夜景')).toBe('')
  })
  it('挑成景點時一起帶過去', () => {
    const t = run(trip({ adult: 2 }, [['taiwan', '台南', 2]]), 'hope.add', { text: '泡溫泉', quote: '泡溫泉（阿嬤要無障礙）' }); expect(run(t, 'hope.pick', { id: t.hopes[0]!.id, name: '泡溫泉' }).spots[0]!.note).toBe('阿嬤要無障礙')
  })
})
