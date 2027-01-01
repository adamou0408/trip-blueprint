import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip, execute, type Ctx } from '../src/core/actions'
import { simulated, talk } from '../src/core/chat'
import { CITIES } from '../src/core/cities'
import { playExample } from '../src/core/examples'
import type { Plan } from '../src/core/planb'
import type { Role, Trip, Via } from '../src/core/types'
import { askFor, daysOf, hoursOf, stayOn, zoneOf, type DaySky } from '../src/core/weather'
import { handle, type Env } from '../server/index'
import { forget, weather } from '../server/weather'

const ctx = (role: Role = 'planner', via: Via = 'screen', id = 'me'): Ctx => { let n = 0; return { actor: { id, name: role, role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `${role}${++n}${Math.random().toString(36).slice(2, 8)}` } }
const P = ctx()
const run = (t: Trip, name: string, input: unknown = {}, c = P) => execute(t, name, input, c).trip
const ask = (t: Trip, at: string, why: 'rain' | 'tired', sky: DaySky[] = []) => execute(t, 'trip.planb', { at, why, sky }, P).result as Plan[]
const strip = ({ log: _l, version: _v, ...t }: Trip) => t
const day = (date: string, wet: DaySky['wet'] = null): DaySky => ({ date, sky: wet ? 'rain' : 'sun', low: 20, high: 26, wet })

/** 兩天都在台南：第二天戶外，第三天室內 */
function small(): Trip {
  let t = run(createTrip({}, P), 'place.choose', { place: 'taiwan' })
  t = run(t, 'trip.setBasics', { days: 4 }); t = run(t, 'trip.setStart', { start: '2027-04-02' })
  for (const [name, rain] of [['古堡', false], ['海灘', false], ['美術館', true], ['室內市集', true]] as const) t = run(t, 'spot.add', { name, rain })
  const d = (title: string, items: object[]) => ({ kind: 'main', title, items })
  return run(t, 'plan.fill', { days: [d('到台灣', [{ time: '10:00', title: '搭車' }]), d('古堡', [{ time: '09:00', title: '古堡', cost: { ticket: 100 }, onDay: ['門票'] }, { time: '12:00', title: '午餐' }, { time: '14:00', title: '海灘' }, { time: '18:00', title: '晚餐', backup: '太累就外帶回房間吃。' }]), d('美術館', [{ time: '10:00', title: '美術館' }]), d('回家', [{ time: '10:00', title: '搭車回家' }])] })
}
const D2 = '2027-04-03'

describe('旅途中臨時要改', () => {
  it('下雨：改去還沒排的室內景點、和後面的室內行程對調、或不去', () => {
    const t = small(), list = ask(t, `${D2}T08:40`, 'rain')
    expect(list.map((p) => p.id)).toEqual(['indoor', 'trade', 'skip'])
    const a = run(t, 'day.adapt', list[0]!.input)
    // 換掉的留作備案，原本的花費和要帶的不留著誤導
    expect(a.plan[1]!.items[0]).toMatchObject({ title: '室內市集', backup: '古堡', cost: {}, onDay: [] })
    const b = run(t, 'day.adapt', list[1]!.input)
    expect([b.plan[1]!.title, b.plan[1]!.items[0]!.title, b.plan[2]!.title, b.plan[2]!.items.map((i) => i.title)]).toEqual(['美術館', '美術館', '古堡', ['古堡']])
    for (const p of list) expect(strip(run(run(t, 'day.adapt', p.input), 'trip.undo'))).toEqual(strip(t))
  })
  it('只改會淋到的時段；那天也下雨就不對調；雨早停可以等', () => {
    const t = small(), at = `${D2}T08:40`
    const pm = ask(t, at, 'rain', [day(D2, { from: '13:00', to: '18:00' }), day('2027-04-04')])
    expect(pm.find((p) => p.id === 'indoor')!.lines.map((l) => l.was)).toEqual(['海灘'])
    expect(pm.find((p) => p.id === 'trade')!.note).toBe('那天預報不會下雨')
    expect(ask(t, at, 'rain', [day(D2, { from: '13:00', to: '18:00' }), day('2027-04-04', { from: '08:00', to: '20:00' })]).some((p) => p.id === 'trade')).toBe(false)
    expect(ask(t, at, 'rain', [day(D2, { from: '20:00', to: '21:00' })])).toEqual([])
    const short = [day(D2, { from: '13:00', to: '15:00' })], dinner = run(t, 'item.update', { id: t.plan[1]!.items[3]!.id, time: '16:00' })
    expect(ask(t, at, 'rain', short).find((p) => p.id === 'later')!.input.edits[0]).toMatchObject({ time: '15:00' })
    expect(ask(dinner, at, 'rain', short).some((p) => p.id === 'later')).toBe(false)
  })
  it('好幾站：別站的室內景點和別站的日子都不提', () => {
    let t = run(small(), 'stops.set', { stops: [{ place: 'taiwan', name: '台南', nights: 2 }, { place: 'taiwan', name: '台北', nights: 1 }] })
    const at = `${D2}T08:40`, near = (name: string, where: string) => { t = run(t, 'spot.remove', { id: t.spots.find((s) => s.name === name)!.id }); t = run(t, 'spot.add', { name, rain: true, near: where }) }
    near('室內市集', '台北'); near('美術館', '台北')
    expect(ask(t, at, 'rain').map((p) => p.id)).toEqual(['skip'])
    near('室內市集', '台南')
    expect(ask(t, at, 'rain').map((p) => p.id)).toEqual(['indoor', 'skip'])
  })
  it('備案寫的地方當天已經排了，就不再提', () => {
    let t = small(); const d = t.plan[1]!
    t = run(t, 'item.update', { id: d.items[0]!.id, backup: '下雨就改去美術館。' }); t = run(t, 'item.update', { id: d.items[3]!.id, title: '美術館' })
    expect(ask(t, `${D2}T08:40`, 'rain')[0]!.lines[0]!.now).toBe('室內市集')
  })
  it('公休的不會提；訂好的不會動', () => {
    let t = small()
    // 2027-04-03 是星期六
    t = run(t, 'spot.update', { id: t.spots.find((s) => s.name === '室內市集')!.id, closed: [6] })
    expect(JSON.stringify(ask(t, `${D2}T08:40`, 'rain'))).not.toContain('室內市集')
    for (const i of t.plan[1]!.items) t = run(t, 'item.update', { id: i.id, fixed: true })
    expect(ask(t, `${D2}T08:40`, 'rain')).toEqual([]); expect(ask(t, `${D2}T08:40`, 'tired')).toEqual([])
    expect(() => run(t, 'day.adapt', { day: t.plan[1]!.id, label: 'x', edits: [{ id: t.plan[1]!.items[0]!.id, skip: true }] })).toThrow('已經訂好')
  })
  it('累了：先休息順延、少去一個、回去休息；寫過的備案先用', () => {
    let t = small()
    const list = ask(t, `${D2}T08:40`, 'tired')
    expect(list.map((p) => p.id)).toEqual(['rest', 'skip', 'home'])
    const r = run(t, 'day.adapt', list[0]!.input).plan[1]!.items
    expect(r.map((i) => `${i.time} ${i.title}`).slice(0, 3)).toEqual(['08:40 休息', '09:40 古堡', '12:40 午餐'])
    // 後面有訂好的：只順延到它之前，來不及就不提
    const fixed = run(t, 'item.update', { id: t.plan[1]!.items[1]!.id, fixed: true })
    expect(run(fixed, 'day.adapt', ask(fixed, `${D2}T08:40`, 'tired')[0]!.input).plan[1]!.items.find((i) => i.fixed)!.time).toBe('12:00')
    for (const i of t.plan[1]!.items.slice(0, 3)) t = run(t, 'item.mark', { id: i.id, state: 'done' })
    expect(ask(t, `${D2}T17:30`, 'tired')[0]).toMatchObject({ id: 'own', label: '外帶回房間吃' })
  })
  it('範例每一天、每個時間問，提的都真的能改、能復原', () => {
    for (const id of ['seaside', 'osaka', 'alps', 'okinawa']) {
      let t: Trip; try { t = playExample(id, P, 'daily') } catch { continue }
      t.plan.forEach((d, n) => { for (const h of ['07:00', '13:00', '21:30']) for (const why of ['rain', 'tired'] as const) for (const p of ask(t, `${new Date(Date.parse(t.start) + n * 864e5).toISOString().slice(0, 10)}T${h}`, why)) {
        expect(p.label.length).toBeGreaterThan(1)
        expect(strip(run(run(t, 'day.adapt', p.input), 'trip.undo'))).toEqual(strip(t))
      } })
    }
    const sea = playExample('seaside', P, 'daily')
    expect(ask(sea, `${new Date(Date.parse(sea.start) + 864e5).toISOString().slice(0, 10)}T07:00`, 'rain')[0]!.label).toContain('室內市集')
  })
  it('兩個入口一樣；沒權限的哪邊都做不到；AI 要人按了才算', async () => {
    const t = small(), at = `${D2}T08:40`
    const turn = await talk(t, '下雨了', simulated, P, at)
    expect(turn.preview!.calls[0]!.input).toEqual(ask(t, at, 'rain')[0]!.input)
    expect(() => execute(t, 'day.adapt', ask(t, at, 'rain')[0]!.input, ctx('planner', 'ai'))).toThrow('先讓人看過')
    const settled = run(t, 'trip.settle', { done: true }), kid = ctx('companion', 'screen', t.members[1]!.id)
    expect(() => run(settled, 'day.adapt', ask(t, at, 'rain')[0]!.input, kid)).toThrow('定案')
    expect((await talk(settled, '有人累了', simulated, kid, at)).preview!.calls[0]!.name).toBe('proposal.add')
    expect(() => run(t, 'day.adapt', ask(t, at, 'rain')[0]!.input, ctx('viewer'))).toThrow('沒有這個權限')
  })
})

const met = (rows: [string, number, number, string, (1 | 6)?][]) => ({ properties: { meta: { updated_at: '2027-04-02T00:00:00Z' }, timeseries: rows.map(([time, temp, mm, code, h = 1]) => ({ time, data: { instant: { details: { air_temperature: temp } }, [`next_${h}_hours`]: { summary: { symbol_code: code }, details: { precipitation_amount: mm } } } })) } })
describe('天氣', () => {
  const full = (date: string, mm: (h: number) => number) => Array.from({ length: 24 }, (_, h): [string, number, number, string] => [`${date}T${String(h).padStart(2, '0')}:00:00Z`, 10 + h / 2, mm(h), mm(h) ? 'rain' : 'clearsky_day'])
  it('照當地的日期整理，半夜的雨不算', () => {
    // 台北 14 點到 16 點下雨
    const d = daysOf(hoursOf(met([...full('2027-04-02', () => 0), ...full('2027-04-03', (h) => (h === 6 || h === 7 ? 2 : h === 18 ? 5 : 0))])), 'Asia/Taipei')
    expect(d.find((x) => x.date === D2)).toMatchObject({ sky: 'rain', wet: { from: '14:00', to: '16:00' } })
    expect(d.find((x) => x.date === '2027-04-02')).toMatchObject({ sky: 'sun', wet: null })
  })
  it('一小時和六小時的不重疊，資料不到傍晚的那天不算', () => {
    const h = hoursOf(met([['2027-04-02T00:00:00Z', 10, 0, 'cloudy'], ['2027-04-02T01:00:00Z', 10, 3, 'rain', 6], ['2027-04-02T02:00:00Z', 10, 3, 'rain', 6]]))
    expect(h).toHaveLength(2); expect(daysOf(h, 'UTC')).toEqual([])
    expect(hoursOf({})).toEqual([]); expect(hoursOf(null)).toEqual([])
  })
  it('幾天後一段六小時：大半在半夜的雨不算白天下雨', () => {
    const six = (wet: number) => daysOf(hoursOf(met([2, 8, 14, 20].map((h) => [`2027-04-02T${String(h).padStart(2, '0')}:00:00Z`, 10, h === wet ? 5 : 0, 'rain', 6]))), 'UTC')[0]
    expect([six(2)!.wet, six(20)!.wet]).toEqual([null, null]); expect(six(14)!.wet).toEqual({ from: '14:00', to: '20:00' })
  })
  it('每天查住的那一站，位置只到小數一位', () => {
    const t = run(small(), 'stops.set', { stops: [{ place: 'japan', name: '京都', nights: 2 }, { place: 'usa', name: '紐約', nights: 1 }] })
    expect([1, 2, 3, 4].map((n) => stayOn(t, n)!.name)).toEqual(['京都', '京都', '紐約', '紐約'])
    expect(askFor(t, 3)).toMatchObject({ date: '2027-04-04', name: '紐約', at: [40.7, -74], zone: 'America/New_York' })
    // 只寫國家就說是哪個城市；名字對不到的不猜
    expect(askFor(small(), 1)).toMatchObject({ name: '台北' }); expect(askFor(small(), 1)!.lost).toBeUndefined()
    expect(askFor(run(small(), 'stops.set', { stops: [{ place: 'taiwan', name: '秘密海邊', nights: 3 }] }), 1)!.lost).toBe(true)
    expect(zoneOf({ place: 'canada', name: '多倫多' })).toBe('America/Toronto')
    // 還沒有國家資料的城市也要對，一個都不能漏
    expect(zoneOf({ place: 'other', name: '巴黎' })).toBe('Europe/Paris')
    for (const c of CITIES.filter((x) => x.place === 'other')) expect(new Intl.DateTimeFormat('en', { timeZone: zoneOf(c) }).resolvedOptions().timeZone).toBeTruthy()
  })
  describe('伺服器代問', () => {
    beforeEach(() => { forget(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
    const url = (q: string) => new URL(`http://x/api/weather?${q}`), ok = () => Response.json(met([['2027-04-02T00:00:00Z', 10, 0, 'cloudy']]), { headers: { expires: new Date(Date.now() + 36e5).toUTCString() } })
    it('到期前不重問，位置抹掉細節，不帶出是誰', async () => {
      const get = vi.fn(async (_u: string, _o?: RequestInit) => ok())
      await Promise.all([weather(url('lat=25.0412&lon=121.5298'), get as never), weather(url('lat=25.0&lon=121.5'), get as never)])
      await weather(url('lat=25.0&lon=121.5'), get as never)
      expect(get).toHaveBeenCalledTimes(1); expect(get.mock.calls[0]![0]).toMatch(/lat=25&lon=121\.5$/)
    })
    it('連不到就明說；位置亂填不收；狂問會停', async () => {
      await expect(weather(url('lat=1&lon=1'), (async () => { throw new Error('x') }) as never)).rejects.toMatchObject({ status: 502 })
      for (const q of ['lat=91&lon=0', 'lat=a&lon=0', '', 'lat=1e1&lon=0']) expect((await handle(new Request(url(q)), {} as Env)).status).toBe(400)
      const get = vi.fn(async () => ok())
      for (let i = 0; i < 80; i++) await weather(url(`lat=${i}&lon=3`), get as never).catch(() => {})
      expect(get.mock.calls.length).toBeLessThan(61)
    })
  })
})
