import data from '../data/examples.json'
import { blockers, createTrip, execute, type Ctx } from './actions'
import { planned } from './status'
import { OPEN_STATIONS, openChecks } from './template'
import type { Costs, CostKey, DayKind, StationId, Trip, Wish } from './types'

interface Example {
  id: string; party: number[]; wish: Wish; stops: [string, string, number][]; name: string; cap: number; groups: string[]
  extra: Costs; spots: { name: string; kind: 'must' | 'maybe'; rain: boolean }[]
  decisions: { station: StationId; choice: string; rejected: string; reason: string; source: string }[]
  days: { kind: DayKind; title: string; note: string; cost: Costs; items: { time: string; title: string; why: string; cost: Costs; prep: string[]; onDay: string[]; backup: string }[] }[]
}
/** 四趟虛構旅程，不是真實家庭，也不是 Amber 的行程。 */
export const EXAMPLES = data as unknown as Example[]

/** 用和畫面相同的功能，一步一步把範例走到指定的站。 */
export function playExample(id: string, ctx: Ctx, until: StationId = 'ready'): Trip {
  const e = EXAMPLES.find((x) => x.id === id)
  if (!e) throw new Error('沒有這個範例')
  let t = createTrip({ name: e.name, example: true }, ctx)
  const last = OPEN_STATIONS.indexOf(until)
  const run = (name: string, input: unknown) => { t = execute(t, name, input, ctx).trip }
  const main = e.stops[0]![0]
  const does: Record<string, () => void> = {
    pick() {
      run('trip.setBasics', { adult: e.party[0], elder: e.party[1], kid: e.party[2], days: e.days.length, wishes: [e.wish] })
      const others = (execute(t, 'places.compare', {}, ctx).result as { place: { id: string } }[]).map((c) => c.place.id).filter((p) => p !== main)
      run('place.shortlist', { places: [main, ...others.slice(0, 2)] })
      for (const m of t.members) run('place.vote', { member: m.id, place: main })
      run('place.choose', { place: main, reason: e.decisions[0]!.reason })
      run('stops.set', { stops: e.stops.map(([place, name, nights]) => ({ place, name, nights })) })
      run('groups.set', { groups: e.groups })
      run('trip.setStart', { start: '2027-07-02' })
      run('cap.set', { cap: e.cap })
      const d = e.decisions.find((x) => x.station === 'route')
      if (d) run('decision.add', { ...d, choice: d.choice.slice(0, 60) })
    },
    needs() { run('groups.set', { groups: e.groups }) },
    book() {
      const p = planned({ plan: e.days.map((d) => ({ ...d, id: '', items: d.items.map((i) => ({ ...i, id: '', fixed: false })) })) } as unknown as Trip)
      for (const k of ['move', 'stay'] as CostKey[]) run('cost.set', { key: k, low: p[k] + (e.extra[k] ?? 0), status: 'booked', source: '虛構訂單' })
      run('deadline.add', { title: '住宿免費取消', date: '2027-06-25', ifMissed: '要付第一晚' })
    },
    sights() {
      // 第一個排得進去的必去，示範「許願 → 景點 → 行程」
      const star = e.spots.find((s) => s.kind === 'must' && e.days.some((d) => d.title.includes(s.name) || d.items.some((i) => i.title.includes(s.name))))
      if (star) { run('hope.add', { text: star.name, level: 'must' }); run('hope.pick', { id: t.hopes[0]!.id, name: star.name }) }
      for (const s of e.spots) if (s !== star) run('spot.add', s)
      if (star?.rain) run('spot.update', { id: t.spots[0]!.id, rain: true })
    },
    daily() {
      for (const { items, ...d } of e.days) {
        run('day.add', d)
        const day = t.plan.at(-1)!.id
        for (const i of items) run('item.add', { day, ...i })
      }
    },
    ready() {},
  }
  for (const s of OPEN_STATIONS.slice(0, last + 1)) {
    does[s]!()
    const d = e.decisions.find((x) => x.station === s)
    if (d && s !== 'pick') run('decision.add', { ...d, choice: d.choice.slice(0, 60) })
    if (s === until && until !== 'ready') break
    for (const c of openChecks(t, s)) run('check.set', { id: c.id, done: true })
    const why = blockers(t, s)
    if (why.length) throw new Error(`${e.name}卡在${s}：${why.join('、')}`)
    run('station.confirm', { station: s })
  }
  return t
}
