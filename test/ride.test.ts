import { describe, expect, it } from 'vitest'
import { ActionError, createTrip, execute, type Ctx } from '../src/core/actions'
import type { Board } from '../src/core/best'
import { chosenOf, handled, offerBoard, slotsOf, wayOffer, type Choice } from '../src/core/book'
import { driveAsk, rideBoard, RIDES } from '../src/core/ride'
import { specOf } from '../src/core/spec'
import { bestOf } from '../src/core/topics'
import type { Trip, Via } from '../src/core/types'

let n = 0
const ctx = (via: Via = 'screen'): Ctx => ({ actor: { id: 'me', name: '我', role: 'planner' }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const code = (f: () => unknown) => { try { f() } catch (e) { return (e as ActionError).code } return 'ok' }
const trip = (stops: [string, string][], who: object = { adult: 2, elder: 0, kid: 0 }) => run(run(createTrip({}, ctx()), 'trip.setBasics', who), 'stops.set', { stops: stops.map(([place, name]) => ({ place, name, nights: 2 })) })
const board = (t: Trip, i = 0) => rideBoard(t, t.stops[i]!)
const src = { title: '官網', url: 'https://example.com/a', checkedAt: '2027-01-01' }

describe('怎麼移動', () => {
  it('每一站八種都看過，只推薦一種；查到的都有來源', () => {
    const t = trip([['japan', '東京'], ['japan', '沖繩'], ['italy', '威尼斯'], ['taiwan', '台南']])
    for (const s of t.stops) {
      const b = rideBoard(t, s); expect(b.options.map((o) => o.id).sort()).toEqual(RIDES.map(([id]) => id).sort()); expect(b.options.every((o) => o.no || o.why)).toBe(true)
      expect(b.options.flatMap((o) => o.marks).filter((m) => m.known === 'checked' && !m.src)).toEqual([])
    }
    expect([board(t).pick, board(t, 2).pick]).toEqual(['metro', 'walk']); expect(board(t, 2).options.find((o) => o.id === 'rent')!.no).toBe('車子進不去')
  })
  it('有人會開車才推薦租車，也只在會改變答案時才問', () => {
    const t = trip([['japan', '東京'], ['japan', '沖繩']]), yes = run(t, 'groups.set', { groups: ['drive'] })
    expect([board(t, 1).pick, driveAsk(t), board(yes, 1).pick, driveAsk(yes)]).toEqual(['charter', ['沖繩'], 'rent', []]); expect(driveAsk(trip([['japan', '東京']]))).toEqual([])
  })
  it('看人：長輩不會被推薦騎車走路；沒查到的票價不亂寫', () => {
    const t = trip([['taiwan', '台南']], { adult: 2, elder: 1, kid: 1 }), b = board(t)
    expect(b.pick).toBe('taxi'); expect(b.options[0]!.price).toBeNull(); expect(b.unknown).toContain('票價')
    expect(board(trip([['taiwan', '台北']])).options[0]).toMatchObject({ id: 'metro', known: 'estimate', per: '一天' })
  })
  it('站和站之間：火車最順，隔著海只剩飛機或船', () => {
    const t = trip([['japan', '東京'], ['japan', '京都'], ['japan', '沖繩']]), legs = slotsOf(t).filter((s) => s.id.startsWith('leg')), b = legs.map((s) => offerBoard(t, s, []))
    expect(b.map((x) => x.pick)).toEqual(['train', 'fly']); expect(b[0]!.unknown).toContain('票價和班次'); expect(b[1]!.options.find((o) => o.id === 'train')!.no).toBe('隔著海')
    const a = run(t, 'offer.add', wayOffer(legs[0]!, 'train', b[0]!)), o = chosenOf(a, legs[0]!.id)!
    expect(o).toMatchObject({ ride: 'train', price: null, state: 'picked' }); expect(handled(o)).toBe(false); expect(handled({ ...o, ride: 'metro' })).toBe(true); expect(run(a, 'trip.undo').offers).toEqual([])
  })
  it('AI 說推薦哪個就是哪個；沒說就照價格、時間和能不能退；日期改過的不算', () => {
    const t = trip([['japan', '東京']]), s = slotsOf(t)[0]!, row = (id: string, price: number | null, o: Partial<Choice> = {}): Choice => ({ id, title: id, price, mins: null, refund: '', until: '', note: '', url: '', old: false, checkedAt: '2027-01-01', ...o })
    expect(offerBoard(t, s, [row('a', 9000), row('b', 5000)]).options[0]).toMatchObject({ id: 'b', why: '最便宜' })
    expect(offerBoard(t, s, [row('a', 9000, { best: true, why: '白天到' }), row('b', 5000)]).options[0]).toMatchObject({ id: 'a' })
    expect(offerBoard(t, s, [row('a', 9000), row('b', 5000, { old: true })]).pick).toBe('a'); expect(offerBoard(t, s, [row('a', 9000, { no: '沒位子' })]).pick).toBe('')
  })
  it('AI 從規格知道要填哪幾站，漏一站不收；採用前不變，人變了草稿就不算', () => {
    const t = trip([['japan', '東京'], ['japan', '京都']]), field = (x: Trip) => specOf(x).find((f) => f.id === 'ride')!, { boards } = execute(t, 'ride.look', {}, ctx()).result as { boards: Board[] }
    expect([field(t).state, field(t).format.includes('京都')]).toEqual(['estimate', true])
    const send = (b: Board[]) => run(t, 'draft.submit', { drafts: [{ field: 'ride', title: '當地怎麼移動', options: [{ label: '地鐵', calls: [{ name: 'best.set', input: { boards: b } }], sources: [src] }] }] }, ctx('ai'))
    expect(code(() => send(boards.slice(0, 1)))).toBe('invalid')
    const d = send(boards); expect([d.best, field(d).state]).toEqual([{}, 'draft'])
    const ok = run(d, 'draft.accept', { picks: [{ id: d.drafts[0]!.id, options: [0] }] }), key = `ride:${t.stops[0]!.id}`
    expect([bestOf(ok, key)!.pick, field(ok).state]).toEqual(['metro', 'settled']); expect(run(ok, 'trip.undo').best).toEqual({})
    expect(run(d, 'trip.setBasics', { elder: 1 }).drafts).toEqual([])
  })
})
