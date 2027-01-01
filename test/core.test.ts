import { rideBoard } from '../src/core/ride'
import { describe, expect, it } from 'vitest'
import { ACTIONS, ActionError, blockers, catalog, confirm, createTrip, execute, preview, restoreCost, upgrade, type Ctx } from '../src/core/actions'
import { boardError, type Board } from '../src/core/best'
import { linksOf, noCodes, readReceipt, slotsOf } from '../src/core/book'
import { findCity } from '../src/core/cities'
import { alertOf, CARE, CARE_CAT, CARES, hoursApart, look, unknownOf } from '../src/core/cares'
import { compare, estimate } from '../src/core/estimate'
import type { Versus } from '../src/core/versus'
import { EXAMPLES, playExample } from '../src/core/examples'
import { hints, hopeList, unplaced } from '../src/core/hopes'
import { mineOf } from '../src/core/duty'
import { applyHabits, habitText, suggest } from '../src/core/habits'
import type { Node } from '../src/core/overview'
import { WISH_WORD } from '../src/core/words'
import { glance } from '../src/core/glance'
import { festivalCard, festivalOf, FESTIVALS } from '../src/core/festivals'
import { nowOf } from '../src/core/road'
import { moodOf, moodOfShared } from '../src/core/mood'
import { routeMap } from '../src/core/routemap'
import { copyShared, shareOf } from '../src/core/share'
import { budget, statusOf } from '../src/core/status'
import { openChecks } from '../src/core/template'
import { PLACES, placeOf } from '../src/core/places'
import type { Care, Role, Trip, Via, Wish } from '../src/core/types'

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
  it('AI 可以查現在狀況', () => expect((execute(base, 'trip.status', {}, ctx('viewer', 'ai')).result as any).done).toBe(4))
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
    expect(statusOf(t).recheck).toEqual(['交通與住宿', '景點取捨', '每日行程', '出門前確認'])
    expect(t.steps.pick.status).toBe('done')
  })
  it('每一種修改都能完整復原', () => {
    const d = full.plan[0]!, i = d.items[0]!
    const edits: [string, unknown][] = [
      ['trip.setBasics', { days: 9, elder: 0 }], ['place.choose', { place: 'italy' }], ['item.update', { id: i.id, prep: ['新的'] }],
      ['item.useBackup', { id: i.id }], ['day.adapt', { day: d.id, label: '改', edits: [{ id: i.id, title: '室內', time: '11:11' }, { id: d.items[1]!.id, skip: true }, { id: d.items[2]!.id, day: full.plan[1]!.id }], add: [{ time: '12:00', title: '休息' }] }], ['day.remove', { id: d.id }], ['day.swap', { a: d.id, b: full.plan[1]!.id }], ['groups.set', { groups: [] }],
      ['hope.add', { text: '看海', level: 'must' }], ['hope.update', { id: full.hopes[0]!.id, level: 'ref' }], ['hope.pick', { id: full.hopes[0]!.id, name: '新景點' }], ['hope.remove', { id: full.hopes[0]!.id }],
      ['member.duty', { member: full.members[1]!.id, duties: ['scout'] }], ['trip.reply', { member: full.members[1]!.id, ok: true }], ['item.mark', { id: i.id, state: 'skip' }], ['member.invite', { member: full.members[1]!.id }],
      ['check.set', { id: 'pick.1', done: false }], ['trip.setCares', { watch: { nap: 'must', walk: 'off' }, maxHours: 4 }], ['fact.set', { place: 'japan', key: 'air', tone: 'good', text: '沒有燒田' }], ['trip.setBasics', { month: 2, wishes: ['snow'] }], ['cost.kid', { key: 'food', share: 1 }], ['item.move', { id: i.id, day: full.plan[1]!.id, time: '09:00' }],
      ['proposal.add', { text: '改走慢一點', on: d.id }], ['trip.settle', { done: true }], ['stops.add', { place: 'italy', name: '羅馬' }], ['offer.add', { slot: 'go', title: '早班', price: 30000, pick: true }], ['offer.add', { slot: 'go', title: '火車', ride: 'train', best: true, why: '快', pick: true }], ['best.set', { boards: [rideBoard(full, full.stops[0]!)] }], ['entry.set', { place: 'japan', visa: '免簽' }], ['trip.setPassport', { passport: '日本' }], ['plan.fill', { days: full.plan.map((d) => ({ kind: d.kind, title: d.title, items: [] })) }], ['draft.submit', { drafts: [{ field: 'when', title: '日期', options: [] }] }], ['trip.restore', { to: full.log[3]!.id, version: full.version }], ['stops.set', { stops: [{ place: 'japan', name: '東京', nights: 2 }] }],
    ]
    for (const [name, input] of edits) {
      const back = run(run(full, name, input), 'trip.undo')
      expect([name, strip(back)]).toEqual([name, strip(full)])
    }
    const who = { member: full.members[1]!.id }, asked = run(full, 'member.invite', who)
    expect(strip(run(run(asked, 'member.uninvite', who), 'trip.undo'))).toEqual(strip(asked))
  })
  it('連續復原會一步一步往回，紀錄只增加', () => {
    let t = run(run(full, 'trip.rename', { name: 'A' }), 'trip.rename', { name: 'B' })
    t = run(run(t, 'trip.undo'), 'trip.undo')
    expect(t.name).toBe(full.name)
    expect(t.log).toHaveLength(full.log.length + 4)
  })
  it('沒勾完不能確認，可以略過並記得', () => {
    let t = run(createTrip({}, P), 'place.choose', { place: 'japan' })
    // 規劃途中不用勾；漏了就走不成的事，出門前才收
    expect(code(() => run(t, 'station.confirm', { station: 'pick' }))).toBe('ok')
    expect(code(() => run(t, 'station.confirm', { station: 'needs' }))).toBe('ok')
    expect(blockers(t, 'route')).toEqual(['還沒選出發日'])
    t = run(t, 'station.skip', { station: 'pick' })
    expect(statusOf(t).skipped).toEqual(['去哪裡'])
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
  it('家人可以許願；重要程度由人決定，大家都能標', () => {
    const fam = ctx('companion')
    expect(last(add(base, { text: '吃冰' }, fam)).level).toBe('want')
    expect(last(add(base, { text: '吃冰', level: 'must' }, fam)).level).toBe('must')
  })
})

describe('預算區間', () => {
  const members = playExample('osaka', P, 'pick').members
  it('沒有資料就不估', () => expect(estimate([{ place: 'hongkong', days: 3 }], members)).toBeNull())
  it('橙色警示不進前三名', () => {
    for (const wish of Object.keys(WISH_WORD) as Wish[]) for (const days of [2, 5, 12])
      expect(compare({ ...createTrip({}, P), members, days, wishes: [wish] }).slice(0, 3).every((c) => c.place.safety !== 'orange')).toBe(true)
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

describe('精簡過的檢查', () => {
  it('略過的站不擋出發，但漏了就走不成的事還是要勾', () => {
    let t = run(playExample('osaka', P, 'pick'), 'trip.setStart', { start: '2027-07-02' })
    for (const station of ['pick', 'needs', 'route', 'book', 'sights', 'daily']) t = run(t, 'station.skip', { station })
    t = run(t, 'plan.scaffold')
    expect(statusOf(t).next?.id).toBe('ready')
    expect(code(() => run(t, 'station.confirm', { station: 'ready' }))).toBe('blocked')
    for (const id of ['abroad.1', 'abroad.2', 'abroad.3', 'book.1', 'care.4']) t = run(t, 'check.set', { id, done: true })
    expect(statusOf(run(t, 'station.confirm', { station: 'ready' }))).toMatchObject({ ready: true, next: null })
  })
  it('第一版範本的舊旅行，也只在出門前收漏了就走不成的事', () => {
    const t = { ...run(createTrip({}, P), 'place.choose', { place: 'taiwan' }), template: 1 }
    expect(blockers(t, 'pick')).toEqual([]); expect(blockers(t, 'ready').join()).toContain('1 項')
  })
})

describe('旅途中', () => {
  const t = playExample('osaka', P), first = t.plan[0]!.items
  it('知道還沒出發、旅途中、回家了', () => {
    expect(nowOf(t, '2027-07-01T09:00')).toMatchObject({ phase: 'before', toGo: 1 })
    expect(nowOf(t, '2027-07-30T09:00').phase).toBe('after')
    expect(nowOf({ ...t, start: '' }, '2027-07-01T09:00').phase).toBe('unset')
  })
  it('做完一件就換下一件，全部做完看明天；晚了不會自己消失', () => {
    expect(nowOf(t, `2027-07-02T${first[0]!.time}`)).toMatchObject({ day: 1, minutes: 0, next: { id: first[0]!.id } })
    expect(nowOf(t, '2027-07-02T23:59').next!.id).toBe(first[0]!.id)
    let x = run(t, 'item.mark', { id: first[0]!.id, state: 'done' }, ctx('companion'))
    expect(nowOf(x, '2027-07-02T09:00').next!.id).toBe(first[1]!.id)
    for (const i of first) x = run(x, 'item.mark', { id: i.id, state: 'done' })
    expect(nowOf(x, '2027-07-02T21:00')).toMatchObject({ next: null, tomorrow: { day: 2 } })
  })
  it('出發後換備案，不用重新確認前面的站', () => {
    const i = t.plan.flatMap((d) => d.items).find((i) => i.backup && !i.fixed)!
    expect(statusOf(run(t, 'item.useBackup', { id: i.id })).ready).toBe(true)
  })
})

describe('家人', () => {
  const t = playExample('osaka', P), [, b, c] = t.members, fam = ctx('companion', 'screen', b!.id)
  it('只能替自己回答；行程改了要再看一次', () => {
    const x = run(t, 'trip.reply', { ok: true }, fam)
    expect(x.replies[b!.id]).toMatchObject({ ok: true, stale: false })
    expect(code(() => run(t, 'trip.reply', { member: c!.id, ok: true }, fam))).toBe('forbidden')
    expect(run(x, 'day.update', { id: t.plan[0]!.id, title: '改了' }).replies[b!.id]!.stale).toBe(true)
  })
  it('分工只改看到什麼：不用重新確認，也不多給權限', () => {
    let x = run(run(t, 'trip.reply', { ok: true }, fam), 'member.duty', { duties: ['drive', 'scout'] }, fam)
    x = run(x, 'hope.add', { text: '想看夜景' })
    expect(x.replies[b!.id]!.stale).toBe(false); expect(statusOf(x).ready).toBe(true)
    const m = mineOf(x, b!.id, '2027-07-02T07:00')
    expect(m.goal!.title).toBe(x.plan[0]!.items[0]!.title); expect(m.open.map((o) => o.name)).toContain('想看夜景')
    expect(mineOf(x, c!.id, '2027-07-02T07:00')).toMatchObject({ goal: null, open: [], simple: false })
    expect(code(() => run(x, 'trip.settle', { done: true }, fam))).toBe('forbidden')
    expect(code(() => run(t, 'member.duty', { member: c!.id, duties: [] }, fam))).toBe('forbidden')
    expect(code(() => run(t, 'member.duty', { member: t.members.find((k) => k.age === 'kid')!.id, duties: ['drive'] }))).toBe('invalid')
  })
  it('邀請和分享只能由人做，AI 叫不動', () => {
    for (const name of ['member.invite', 'member.uninvite', 'share.preview']) expect([name, code(() => preview(t, [{ name, input: { member: b!.id } }], ctx('planner', 'ai')))]).toEqual([name, 'unknown'])
  })
})

describe('分享', () => {
  let t = playExample('osaka', P)
  t = run(t, 'member.update', { member: t.members[0]!.id, name: '王小明', needs: ['會過敏'] })
  t = run(t, 'item.add', { day: t.plan[0]!.id, time: '07:00', title: '王小明帶大家集合', why: '電話 0912-345-678，訂位 AB12CD、QWERTY，寄到 a.b@example.com，看 https://example.com/x?token=1', fixed: true })
  t = run(run(t, 'proposal.add', { text: '秘密提議' }), 'hope.add', { text: '秘密願望' })
  const s = shareOf(t, true), all = JSON.stringify(s)
  it('不帶出名字、需求、聯絡方式、代號、提議和紀錄', () => {
    for (const x of ['王小明', '會過敏', '0912', 'AB12CD', 'QWERTY', 'example.com', '秘密', '虛構訂單']) expect([x, all.includes(x)]).toEqual([x, false])
    expect(all).toContain('大人帶大家集合')
  })
  it('時間和一般文字不會被誤遮', () => { const all2 = JSON.stringify(shareOf(playExample('osaka', P), true)); expect(all2).not.toMatch(/（(號碼|代號|信箱)）/) })
  it('一眼看出：在哪、亮點真的排進去了、適合誰、累不累', () => {
    const g = glance(shareOf(playExample('osaka', P), true))
    // 七天裡只有來回兩天整天移動，其他每天最多一個地方
    expect(g).toMatchObject({ abroad: true, where: ['日本', '大阪'], pace: 1 })
    expect(g.best.map((b) => [b.name, b.day])).toEqual([['主題樂園', 3], ['奈良', 5], ['水族館', 6]])
    expect(g.fit.map((f) => f.text)).toEqual(['帶長輩', '帶小孩'])
    expect(glance(shareOf(playExample('seaside', P), true))).toMatchObject({ abroad: false, pace: 2 })
    expect(shareOf(playExample('osaka', P), true).example).toBe(true); expect(copyShared(shareOf(playExample('osaka', P), true), P).example).toBe(false)
  })
  it('備註不帶出去；只說幾月、哪個節慶，不說哪一天', () => {
    let x = run(createTrip({}, P), 'place.choose', { place: 'japan' })
    x = run(run(x, 'stops.set', { stops: [{ place: 'japan', name: '京都', nights: 4 }] }), 'trip.setStart', { start: '2027-04-02' })
    x = run(run(x, 'day.add', { kind: 'main', title: '賞櫻', note: '鑰匙在信箱' }), 'spot.add', { name: '寺院', note: '找阿姨拿票' })
    const s2 = shareOf(x, true), all2 = JSON.stringify(s2)
    expect(s2).toMatchObject({ month: 4, fest: 'sakura' }); expect(all2).not.toMatch(/鑰匙|阿姨|2027|04-02/); expect(copyShared(s2, P)).toMatchObject({ start: '', month: null })
  })
  it('畫面跟著地方和日期：節慶優先，其次季節，熱帶沒有四季', () => {
    const at = (place: string, name: string, start: string) => moodOf(run(run(run(createTrip({}, P), 'place.choose', { place }), 'stops.set', { stops: [{ place, name, nights: 3 }] }), 'trip.setStart', { start }))
    expect(at('japan', '京都', '2027-04-02')).toEqual({ kind: 'temple', look: 'sakura' }); expect(at('japan', '京都', '2027-08-20').look).toBe('summer')
    expect(at('japan', '沖繩', '2027-12-20')).toEqual({ kind: 'sea', look: 'winter' }); expect(at('singapore', '新加坡', '2027-12-20').look).toBeUndefined()
    expect(moodOfShared({ stops: [{ place: 'japan', name: '東京' }] }).look).toBeUndefined()
  })
  it('路線圖：找得到的城市才畫點，缺一站線就斷開，不猜位置', () => {
    const S = (place: string, name: string) => ({ place, name })
    const a = routeMap([S('italy', '威尼斯'), S('dolomites', '多洛米蒂'), S('italy', '米蘭')])!; expect([a.base, a.dots.length, a.legs.length, a.home]).toEqual(['europe', 3, 2, null])
    const b = routeMap([S('japan', '東京'), S('japan', '沒聽過的村'), S('japan', '大阪')])!; expect([b.dots.map((d) => d.n), b.legs.length]).toEqual([['1', '3'], 0])
    expect(routeMap([S('japan', '大阪')])!.home).not.toBeNull(); expect(routeMap([S('taiwan', '南部海邊')])).toMatchObject({ dots: [], area: '台灣' }); expect(routeMap([])).toBeNull()
    for (const d of [...a.dots, ...b.dots, ...routeMap([S('japan', '東京'), S('usa', '紐約'), S('italy', '羅馬')])!.dots]) expect(d.x > 0 && d.x < 340 && d.y > 0 && d.y < 190).toBe(true)
  })
  it('可以不給看花費', () => { const x = shareOf(t, false); expect(x.cost).toBeNull(); expect(JSON.stringify(x)).not.toMatch(/"(move|stay|food|ticket)":\d/) })
  it('複製成自己的：日期和勾選都清空，記得一路的來源', () => {
    const a = copyShared(s, P), b = copyShared(shareOf(a, true), P)
    expect(a).toMatchObject({ start: '', checks: {}, days: t.days }); expect(a.plan[0]!.items.every((i) => !i.fixed)).toBe(true)
    expect(statusOf(a).done).toBe(0)
    expect(b.from!.map((f) => f.id)).toEqual([t.id, a.id])
  })
})

describe('想要的旅行', () => {
  it('可以選好幾種，理由說得清楚；舊存檔的那一種還在', () => {
    const t = run(createTrip({}, P), 'trip.setBasics', { wishes: ['snow', 'spa'], days: 6 }), top = compare(t)
    expect(top[0]!.place.id).toBe('japan'); expect(top[0]!.good.join()).toContain('能滑雪')
    expect(code(() => run(t, 'trip.setBasics', { wishes: ['snow', 'spa', 'sea', 'food'] }))).toBe('invalid')
    const { wishes: _, ...old } = t; expect(upgrade({ ...old, wish: 'sea' } as unknown as Trip).wishes).toEqual(['sea'])
  })
})
describe('旅遊導圖', () => {
  it('分支一次看完，缺的和沒排的會標出來', () => {
    const by = (t: Trip) => Object.fromEntries((execute(t, 'trip.overview', {}, P).result as Node[]).map((n) => [n.id, n]))
    const a = by(createTrip({}, P)); expect(Object.keys(a)).toHaveLength(9); expect(a.where!.tone).not.toBe('bad'); expect(a.cost!.value).toBe('先不估')
    const t = playExample('osaka', P), b = by(t)
    expect(b.missing).toMatchObject({ tone: 'ok', go: null }); expect(b.steps!.value).toBe('完成 6 步，共 6 步'); expect(b.days!.lines).toHaveLength(7)
    expect(by(run(t, 'check.set', { id: 'care.4', done: false })).missing).toMatchObject({ value: '1 件', tone: 'mid' })
    expect(by(run(t, 'hope.add', { text: '看鯨魚', level: 'must' })).hopes!.tone).toBe('bad')
  })
})
describe('習慣和節慶', () => {
  it('記住一起去的人，下次自動帶入；記過的不再問', () => {
    let old = playExample('osaka', P); old = run(old, 'member.update', { member: old.members[0]!.id, name: '阿公', needs: ['走不久'] })
    const habits = suggest(old, [])
    expect(habitText(habits[0]!)).toContain('走不久')
    expect(suggest(old, habits)).toEqual([])
    let t = createTrip({}, P); applyHabits(habits, (n, i) => (t = run(t, n, i)))
    expect(t.members.map((m) => [m.name, m.age, m.needs])).toEqual(old.members.map((m) => [m.name, m.age, m.needs]))
    t = createTrip({}, P); applyHabits(habits.map((h) => ({ ...h, on: false })), (n, i) => (t = run(t, n, i)))
    expect(t.log).toHaveLength(1)
  })
  it('地點和日期都對才算碰上節慶', () => {
    const f = FESTIVALS.find((x) => x.id === 'sakura')!
    const t = run(run(createTrip({}, P), 'place.choose', { place: f.place }), 'trip.setStart', { start: '2027-03-22' })
    expect(festivalOf(t)?.id).toBe('sakura')
    expect(festivalOf(run(t, 'trip.setStart', { start: '2027-06-01' }))).toBeNull()
    expect(festivalOf(run(t, 'stops.set', { stops: [{ place: 'japan', name: '沖繩', nights: 5 }] }))).toBeNull()
    // 平溪只有兩天放天燈，中間那幾天不算
    const p = run(run(run(createTrip({}, P), 'trip.setBasics', { days: 2 }), 'place.choose', { place: 'taiwan' }), 'trip.setStart', { start: '2027-02-20' })
    expect(festivalOf(p)?.id).toBe('pingxi'); expect(festivalOf(run(p, 'trip.setStart', { start: '2027-02-22' }))?.id).not.toBe('pingxi')
    for (const f of FESTIVALS) expect(festivalCard(f).abroad).toBe(f.place !== 'taiwan')
  })
})

describe('選了最想要，地方跟著篩', () => {
  const ask = (wishes: Wish[], x: Partial<Trip> = {}) => compare({ ...createTrip({}, P), wishes, ...x })
  const by = (l: ReturnType<typeof compare>, m: string) => l.filter((c) => c.match === m).map((c) => c.place.id)
  it('滑雪沒有泰國，月份不對也不算', () => {
    const l = ask(['snow']); expect(by(l, 'none')).toContain('thailand'); expect(by(l, 'all')).toContain('japan')
    expect(l.findIndex((c) => c.match !== 'all')).toBe(by(l, 'all').length)
    expect(by(ask(['snow'], { month: 7 }), 'all')).toEqual([]); expect(by(ask(['snow'], { month: 7, start: '2027-01-20' }), 'all')).toContain('korea')
  })
  it('少一樣的寫清楚少什麼；全都不合，說放寬哪一樣', () => {
    expect(ask(['snow', 'sea']).find((c) => c.place.id === 'switzerland')).toMatchObject({ match: 'some', warn: expect.arrayContaining(['內陸，沒有海']) })
    const t = { ...createTrip({}, P), wishes: ['snow', 'sea'] as Wish[], month: 7 }
    expect(execute(t, 'places.relax', {}, P).result).toEqual([expect.objectContaining({ wish: 'snow' })])
  })
  it('為什麼選自己記下來', () => {
    const t = run(run(createTrip({}, P), 'trip.setBasics', { wishes: ['snow'] }), 'place.choose', { place: 'japan' })
    expect(t.decisions[0]!.reason).toMatch(/看雪滑雪，飛 3 小時起，約/)
  })
})
describe('一起編、再定案', () => {
  const full = playExample('osaka', P), me = full.members[1]!
  const C: Ctx = { ...P, actor: { id: me.id, name: me.name, role: 'companion' } }
  const go = (t: Trip, name: string, input: unknown, c = C) => execute(t, name, input, c).trip
  it('大家都能改；定案後只有開團的人能改，討論照常', () => {
    const t = go(full, 'day.update', { id: full.plan[0]!.id, title: '慢慢來' }); expect(t.log.at(-1)).toMatchObject({ who: me.id, role: 'companion' })
    expect(code(() => go(t, 'trip.settle', { done: true }))).toBe('forbidden'); expect(code(() => go(t, 'trip.setBasics', { elder: 0 }))).toBe('forbidden')
    const s = run(t, 'trip.settle', { done: true })
    expect(code(() => go(s, 'day.update', { id: full.plan[0]!.id, title: 'x' }))).not.toBe('ok')
    expect(code(() => go(s, 'proposal.add', { text: '還是想改' }))).toBe('ok')
    expect(code(() => go(run(s, 'trip.settle', { done: false }), 'day.update', { id: full.plan[0]!.id, title: 'x' }))).toBe('ok')
  })
  it('家人只能復原自己的；中間別人改過同一處，不蓋掉', () => {
    const d = full.plan[0]!.id, a = go(full, 'day.update', { id: d, title: '家人改的' }), id = a.log.at(-1)!.id, b = run(a, 'trip.rename', { name: '新名字' })
    expect(code(() => go(b, 'trip.undo', { id: b.log.at(-1)!.id }))).toBe('forbidden')
    const back = go(b, 'trip.undo', {}); expect([back.plan[0]!.title, back.name]).toEqual([full.plan[0]!.title, '新名字'])
    expect(code(() => go(run(b, 'day.update', { id: d, title: '我又改' }), 'trip.undo', { id }))).toBe('blocked')
  })
  it('整趟回到某個時候：說得出會還原誰的，能再復原；家人不能做', () => {
    const at = full.log.at(-1)!.id, t = run(go(full, 'trip.rename', { name: 'A' }), 'trip.setStart', { start: '2027-09-09' })
    expect(restoreCost(t, at).map((x) => x.n)).toEqual([1, 1])
    expect(code(() => go(t, 'trip.restore', { to: at, version: t.version }))).toBe('forbidden'); expect(code(() => run(t, 'trip.restore', { to: at, version: 1 }))).toBe('stale')
    const r = run(t, 'trip.restore', { to: at, version: t.version }); expect(strip(r)).toEqual(strip(full)); expect(strip(run(r, 'trip.undo'))).toEqual(strip(t))
  })
  it('長輩小孩先猜需求並標明；點過就不算猜；過敏用藥不猜', () => {
    let t = run(createTrip({}, P), 'trip.setBasics', { adult: 1, elder: 1, kid: 1 }); const e = t.members[1]!
    expect(e).toMatchObject({ needs: ['走不久'], guessed: ['走不久'] }); expect(t.members.flatMap((m) => m.guessed ?? [])).not.toContain('會過敏')
    t = run(run(t, 'member.update', { member: e.id, needs: [] }), 'member.update', { member: e.id, needs: ['走不久'] }); expect(t.members[1]!.guessed).toBeUndefined()
  })
  it('小孩的花費可以調，調回預設就和原本一樣', () => {
    const t = run(createTrip({}, P), 'trip.setBasics', { adult: 2, kid: 2 }), x = run(run(t, 'place.choose', { place: 'japan' }), 'cost.kid', { key: 'food', share: 0 })
    const y = run(x, 'cost.kid', { key: 'food', share: null }); expect(x.costs.food!.range[1]).toBeLessThan(y.costs.food!.range[1]); expect(y.kidShare).toEqual({})
  })
})

describe('黃燈和比一比', () => {
  const of = (t: Trip, id: string, set = {}) => compare(t, set).find((c) => c.place.id === id)!, names = (t: Trip, id: string, set = {}) => of(t, id, set).flags.map((f) => f.care)
  const fam = run(createTrip({}, P), 'trip.setBasics', { elder: 1, kid: 1, month: 8 })
  it('八大類都有，跟這趟無關的不提', () => {
    expect(new Set(CARES.map((k) => CARE[k].cat)).size).toBe(Object.keys(CARE_CAT).length)
    const adults = run(createTrip({}, P), 'trip.setBasics', { month: 8 })
    expect(names(fam, 'italy')).toContain('wheels'); expect(names(adults, 'italy')).not.toContain('wheels')
    expect(names(fam, 'japan')).not.toContain('licence'); expect(names(run(fam, 'groups.set', { groups: ['drive'] }), 'japan')).toContain('licence')
  })
  it('天氣照月份看，時差算夏令時間', () => {
    expect(names(fam, 'japan')).toContain('typhoon'); expect(names(run(fam, 'trip.setBasics', { month: 2 }), 'japan')).not.toContain('typhoon')
    expect(hoursApart('italy', { start: '', month: 7 })).toBe(-6); expect(hoursApart('italy', { start: '', month: 1 })).toBe(-7)
    expect(names(run(run(fam, 'trip.setBasics', { days: 4 }), 'trip.setStart', { start: '2027-05-01' }), 'japan')).toContain('holiday')
  })
  it('一定要提醒的，沒有資料也會說；可以關，但漏了走不成的關不掉', () => {
    const must = run(fam, 'trip.setCares', { watch: { nap: 'must', typhoon: 'off' } }), set = Object.values(must.watch)[0]!
    expect(of(must, 'japan', set).flags[0]).toMatchObject({ care: 'nap', state: 'unknown', text: '還沒有資料' }); expect(names(must, 'japan', set)).not.toContain('typhoon')
    expect(code(() => run(fam, 'trip.setCares', { watch: { visa: 'off' } }))).toBe('invalid')
    expect(run(must, 'trip.setCares', { watch: { nap: 'auto', typhoon: 'auto' } }).watch).toEqual({})
  })
  it('舊的設定換過來，沒勾的還是不提醒', () => {
    const { watch: _w, facts: _f, ...old } = createTrip({}, P), t = upgrade({ ...old, cares: { me: ['money', 'visa'] } } as unknown as Trip)
    expect(t.watch.me).toMatchObject({ local: 'off', days: 'off' }); expect(t.watch.me!.budget).toBeUndefined(); expect(t.facts).toEqual({})
  })
  it('比一比：標出比較好的、一樣的收起來、沒查到就說沒查到', () => {
    const v = execute(run(fam, 'place.shortlist', { places: ['japan', 'switzerland'] }), 'places.versus', {}, P).result as Versus, rows = v.groups.flatMap((g) => g.rows), at = (id: string) => rows.find((r) => r.id === id)!
    expect(v.says).toContainEqual({ need: '想省錢', who: '日本' }); expect(at('total').best).toEqual([0]); expect(at('temp').cells[0]!.src!.url).toMatch(/^https:/)
    expect(v.blank).toContain('沒地方午睡'); expect(v.same.every((r) => r.cells[0]!.text === r.cells[1]!.text)).toBe(true)
    expect(at('lights').cells[0]!.basis).toContain('不代表沒事')
  })
  it('警示、治安、就醫、末班車每個地方都查過，都有來源；查不完整的還是算沒有資料', () => {
    const c = { t: fam, range: null, cheapest: 0 }, seen = (k: Care, id: string) => look(k, placeOf(id), c)
    for (const p of PLACES) for (const k of ['alert', 'crime', 'doctor', 'lasttrain'] as Care[]) if (k !== 'alert' || p.id !== 'taiwan') expect([p.id, k, seen(k, p.id).src?.url]).toEqual([p.id, k, expect.stringMatching(/^https:/)])
    for (const p of PLACES) if (p.id !== 'taiwan') expect([p.id, alertOf(p.id)!.level]).toEqual([p.id, p.safety])
    expect(seen('doctor', 'japan').text).toContain('救護車 119，報警 110'); expect(seen('alert', 'hongkong').text).toContain('陸委會'); expect(seen('alert', 'usa')).toMatchObject({ state: 'soft', text: '外交部灰色，但夏威夷黃色' })
    expect(seen('lasttrain', 'switzerland').state).toBe('unknown'); expect(unknownOf(placeOf('switzerland'), {}, c)).toContain('lasttrain'); expect(unknownOf(placeOf('japan'), {}, c)).not.toContain('lasttrain')
  })
  it('查到的事實優先，換了月份就不算', () => {
    const t = run(fam, 'fact.set', { place: 'japan', key: 'typhoon', tone: 'good', text: '只去北海道，少有颱風' })
    expect(names(t, 'japan')).not.toContain('typhoon'); expect(names(run(t, 'trip.setBasics', { month: 9 }), 'japan')).toContain('typhoon')
  })
})

describe('幫我排順', () => {
  const on = (x: Partial<{ elder: number }> = {}) => run(run(run(createTrip({}, P), 'trip.setBasics', { days: 5, ...x }), 'place.choose', { place: 'japan' }), 'trip.setStart', { start: '2027-04-05' })
  const plan = (t: Trip, ...days: [string, string[][]][]) => run(t, 'plan.fill', { days: days.map(([kind, items]) => ({ kind, title: '那天', items: items.map(([time, title]) => ({ time, title })) })) })
  const list = (t: Trip) => (execute(t, 'plan.review', {}, P).result as { list: { id: string; kind: string; fix?: unknown }[]; gaps: string[] })
  const lunch = ['12:00', '午餐']
  it('碰到公休就換一天，改完沒事，一步就能復原', () => {
    const t = plan(run(run(on(), 'spot.add', { name: '科學館', closed: [2] }), 'spot.add', { name: '城堡', closed: [] }), ['move', []], ['main', [['09:00', '科學館'], lunch]], ['main', [['09:00', '城堡'], lunch]], ['easy', []], ['move', []])
    const f = list(t); expect(f.list.map((x) => x.kind)).toEqual(['closed'])
    const ok = run(t, 'plan.fix', { ids: [f.list[0]!.id] }); expect(list(ok).list).toEqual([]); expect(strip(run(ok, 'trip.undo'))).toEqual(strip(t))
  })
  it('太遠、太趕、撞時間、沒吃飯都看得出來；已訂的不動', () => {
    const t0 = ['A寺', 'B寺', 'C寺'].reduce((t, name, n) => run(t, 'spot.add', { name, closed: [], at: [35 + n, 135] }), on({ elder: 1 }))
    const t = plan(t0, ['move', []], ['main', [['09:00', 'A寺'], ['09:00', 'B寺'], ['15:00', 'C寺']]], ['main', []], ['easy', []], ['move', []])
    expect(new Set(list(t).list.map((x) => x.kind))).toEqual(new Set(['far', 'rush', 'clash', 'meal']))
    const fixed = t.plan[1]!.items.reduce((x, i) => run(x, 'item.update', { id: i.id, fixed: true }), t)
    expect(list(fixed).list.filter((x) => x.fix).map((x) => x.kind)).toEqual(['meal'])
    const all = run(t, 'plan.fix', { ids: list(t).list.map((x) => x.id) }); expect(list(all).list.filter((x) => x.fix)).toEqual([])
  })
  it('沒有資料就說看不出來，不當成沒事', () => { const t = plan(run(on(), 'spot.add', { name: '公園' }), ['move', []], ['main', [['09:00', '公園'], lunch]], ['easy', []], ['easy', []], ['move', []]); expect(list(t)).toEqual({ list: [], gaps: ['公休', '遠近'] }) })
})

describe('去哪裡：一步做完，可以跑很多站', () => {
  const jp = run(run(createTrip({}, P), 'trip.setBasics', { days: 9 }), 'place.choose', { place: 'japan' })
  it('加站不多花天數；只寫國家的換成城市，同一國排在一起', () => {
    let t = run(jp, 'stops.add', { place: 'japan', name: '東京' }); expect(t.stops.map((s) => [s.name, s.nights])).toEqual([['東京', 8]])
    t = run(run(t, 'stops.add', { place: 'switzerland', name: '琉森' }), 'stops.add', { place: 'japan', name: '京都' })
    expect(t.stops.map((s) => s.name)).toEqual(['東京', '京都', '琉森']); expect(t.days).toBe(9); expect(t.stops.reduce((n, s) => n + s.nights, 0)).toBe(8)
    expect(t.costs.move!.range[0]).toBeGreaterThan(jp.costs.move!.range[0])
  })
  it('同名的城市讓人選，不猜', () => { expect(findCity('溫哥華').map((c) => c.place)).toEqual(['usa', 'canada']); expect(findCity('Kyoto').map((c) => c.name)).toEqual(['京都']); expect(findCity('不存在')).toEqual([]) })
  it('以前走到一半的旅行照樣能用，舊的步驟名字也認得', () => {
    const old = { ...jp, template: 1, steps: { ...jp.steps, route: { status: 'done' as const } } }
    expect(statusOf(old).stations.map((s) => s.name)).toEqual(['去哪裡', '同行需求', '交通與住宿', '景點取捨', '每日行程', '出門前確認'])
    expect(run(old, 'station.confirm', { station: 'route' }).steps.pick.status).toBe('done')
  })
})

describe('交通和住宿：一段一段比，去外面訂，再記回來', () => {
  const base = run(run(run(createTrip({}, P), 'trip.setBasics', { days: 6, kid: 1 }), 'place.choose', { place: 'japan' }), 'stops.set', { stops: [{ place: 'japan', name: '東京', nights: 3 }, { place: 'japan', name: '京都', nights: 2 }] })
  const t = run(base, 'trip.setStart', { start: '2027-04-02' }), [go, s1, leg, s2, home] = slotsOf(t)
  const pick = (x: Trip, slot: string, price: number, o: object = {}) => run(x, 'offer.add', { slot, title: `選項${price}`, price, pick: true, ...o })
  const id = (x: Trip, slot: string) => x.offers.find((o) => o.slot === slot && o.state !== 'idea')!.id
  it('路線算得出要訂哪幾段；同一個地方進出就是來回', () => {
    expect(slotsOf(t).map((s) => [s.kind, s.from, s.to])).toEqual([['move', '2027-04-02', '2027-04-02'], ['stay', '2027-04-02', '2027-04-05'], ['move', '2027-04-05', '2027-04-05'], ['stay', '2027-04-05', '2027-04-07'], ['move', '2027-04-07', '2027-04-07']])
    expect(slotsOf(run(t, 'stops.set', { stops: [{ place: 'japan', name: '東京', nights: 5 }] }))[0]).toMatchObject({ round: true, to: '2027-04-07' })
  })
  it('去訂的連結帶日期和人數，不帶姓名', () => {
    const u = linksOf(t, s1!)[0]!; expect(u.url).toContain('checkin=2027-04-02&checkout=2027-04-05&group_adults=2'); expect(u.note).toContain('1 個小孩')
    expect(decodeURIComponent(linksOf(t, go!)[0]!.url)).toContain('from Taipei to 東京 on 2027-04-02')
  })
  it('查到的蓋過估計，沒查的繼續估；全部訂好就是已訂；示範的不算', () => {
    const est = t.costs.stay!.range, a = pick(t, s1!.id, 20000)
    expect(a.costs.stay).toMatchObject({ status: 'estimate' }); expect(Math.abs(a.costs.stay!.range[0] - 20000 - est[0] * 0.4)).toBeLessThan(100)
    const b = pick(a, s2!.id, 15000); expect(b.costs.stay).toMatchObject({ range: [35000, 35000], status: 'checked' })
    const c = run(run(b, 'offer.book', { id: id(b, s1!.id), price: 21000, refund: 'free', until: '2027-03-20' }), 'offer.book', { id: id(b, s2!.id), price: 15000 })
    expect(c.costs.stay).toMatchObject({ range: [36000, 36000], status: 'booked' }); expect(c.deadlines).toMatchObject([{ date: '2027-03-20' }])
    expect(run(c, 'offer.drop', { id: id(c, s1!.id) }).deadlines).toEqual([])
    expect(pick(t, s1!.id, 1, { sim: true }).costs.stay).toEqual(t.costs.stay)
    expect(run(t, 'trip.setBasics', { days: 6, kid: 0 }).costs.stay!.range[0]).toBeLessThan(est[0])
  })
  it('一段只選一個，沒選的留著；訂好的不會被默默換掉；改日期就要重查', () => {
    const a = pick(pick(t, leg!.id, 3000), leg!.id, 2000); expect(a.offers.map((o) => o.state)).toEqual(['idea', 'picked'])
    const b = run(a, 'offer.book', { id: id(a, leg!.id), price: 2000 }); expect(code(() => pick(b, leg!.id, 1))).toBe('blocked')
    const moved = run(pick(t, s1!.id, 20000), 'trip.setStart', { start: '2027-04-09' }); expect(moved.costs.stay).toEqual(t.costs.stay)
    expect(code(() => run(moved, 'offer.pick', { id: id(moved, s1!.id) }))).toBe('stale')
    for (const [name, input] of [['offer.pick', { id: a.offers[0]!.id }], ['offer.book', { id: a.offers[1]!.id, price: 5, refund: 'free', until: '2027-03-01' }], ['offer.drop', { id: a.offers[1]!.id }]] as const) expect([name, strip(run(run(a, name, input), 'trip.undo'))]).toEqual([name, strip(a)])
  })
  it('確認信讀得出金額、取消期限、日期對不對；讀不到就空著，外幣不換算', () => {
    const r = readReceipt('訂單編號：8823910457\nHotel Sakura\n入住 2027年4月2日 退房 2027年4月5日\n房費 TWD 18,000\n總金額 TWD 19,800\n2027年3月25日 前可免費取消', s1!)
    expect(r).toEqual({ price: 19800, other: '', refund: 'free', until: '2027-03-25', dates: true })
    expect(readReceipt('Check-in: 9 Apr 2027\nTotal: JPY 45,000\nNon-refundable', s1!)).toEqual({ price: null, other: 'JPY 45,000', refund: 'no', until: '', dates: false })
    expect(readReceipt('謝謝你的預訂', s1!)).toEqual({ price: null, other: '', refund: '', until: '', dates: null })
  })
  it('訂位代號和護照號碼不留下來，航班號碼留著；分享版不帶訂單', () => {
    expect(noCodes('BR198 早上 9:30')).toBe('BR198 早上 9:30')
    for (const x of ['訂位代號 X7K2PQ', '確認碼：ABCDEF', '訂單 8823910457', '護照 312345678']) expect(noCodes(x)).toContain('（不存）')
    expect(JSON.stringify(shareOf(pick(t, home!.id, 7777, { title: '晚班' }), true))).not.toContain('晚班')
  })
})

describe('去哪裡：全部看過，只推薦一個', () => {
  const board = (x: Partial<Trip>, places?: string[]) => execute({ ...createTrip({}, P), ...x }, 'places.best', places ? { places } : {}, P).result as Board
  it('每個地方都看過，都說得出原因；不推薦橙色警示、飛太久的', () => {
    for (const days of [3, 5, 9]) for (const wishes of [[], ['sea'], ['snow', 'spa']] as Wish[][]) for (const maxHours of [null, 4]) {
      const b = board({ days, wishes, maxHours }); expect(boardError(b, PLACES.map((p) => [p.id, p.name]))).toBeNull()
      expect(b.options.every((o) => o.why)).toBe(true); if (b.pick) expect(placeOf(b.pick).safety).not.toBe('orange')
    }
    expect(board({ wishes: ['snow'], month: 7 }).pick).toBe('')
  })
  it('只在留著比的裡面推薦；沒選月份要說還沒算進去', () => {
    const b = board({ days: 6, wishes: ['snow'] }, ['japan', 'switzerland']); expect(b.pick).toBe('japan'); expect(b.options).toHaveLength(2); expect(b.unknown.join()).toContain('天氣')
    expect(b.options[1]!.why).not.toBe('')
  })
})

describe('多站：人在哪裡就排哪裡', () => {
  const multi = (spots: [string, string?][], nights: [string, string, number][] = [['italy', '羅馬', 3], ['italy', '佛羅倫斯', 2], ['other', '巴黎', 2]]) => {
    let t = run(createTrip({}, P), 'stops.set', { stops: nights.map(([place, name, nights]) => ({ place, name, nights })) })
    for (const [name, near] of spots) t = run(t, 'spot.add', { name, kind: 'must', ...(near ? { near } : {}) })
    return t
  }
  const review = (t: Trip) => execute(t, 'plan.review', {}, P).result as { list: { kind: string; text: string; fix?: unknown }[]; gaps: string[] }
  it('換站那天排移動，景點只排在那一站，全部排進去', () => {
    const t = run(multi([['鐵塔', '巴黎'], ['競技場', '羅馬'], ['噴泉', '羅馬'], ['廣場', '羅馬'], ['聖母院', '佛羅倫斯']]), 'plan.scaffold')
    const day = (n: string) => t.plan.findIndex((d) => d.items.some((i) => i.title === n))
    expect(t.plan).toHaveLength(8); expect(t.plan[3]).toMatchObject({ kind: 'move', title: '到佛羅倫斯' }); expect(t.plan[5]!.title).toBe('到巴黎')
    for (const n of ['競技場', '噴泉', '廣場']) expect([1, 2]).toContain(day(n))
    expect(day('聖母院')).toBe(4); expect(day('鐵塔')).toBe(6)
    expect(review(t).list.filter((f) => ['town', 'go'].includes(f.kind))).toEqual([])
  })
  it('排錯城市、忘了移動，會說出來並給改法；看不出在哪一站的不猜', () => {
    let t = run(multi([['鐵塔', '巴黎'], ['神祕的店']]), 'plan.scaffold')
    expect(t.plan.some((d) => d.title.includes('神祕'))).toBe(false)
    t = run(t, 'item.add', { day: t.plan[1]!.id, time: '16:00', title: '鐵塔' })
    const town = review(t).list.find((f) => f.kind === 'town')!; expect(town.text).toContain('羅馬'); expect(town.fix).toBeTruthy()
    t = run(t, 'plan.fill', { days: t.plan.map((d, n) => (n === 3 ? { kind: 'easy', title: '散步', items: [] } : { kind: d.kind, title: d.title, items: [] })) })
    expect(review(t).list.find((f) => f.kind === 'go')?.text).toContain('佛羅倫斯')
  })
  it('雨天備案和搬過去的那天，都在同一站；很遠的不猜要坐多久', () => {
    let t = multi([['競技場', '羅馬'], ['鐵塔', '巴黎'], ['地下墓穴', '巴黎']]); t = run(t, 'spot.update', { id: t.spots[2]!.id, rain: true }); t = run(t, 'plan.scaffold')
    const list = (execute(t, 'plan.review', {}, P).result as { list: { kind: string; day: number }[] }).list
    expect(list.filter((f) => f.kind === 'rain' && f.day < 5)).toEqual([])
    expect(t.plan[5]!.note).toContain('還沒查'); expect(t.plan[5]!.items.map((i) => i.title)).toEqual(['早餐、退房', '前往巴黎', '今晚決定明天'])
  })
  it('採用幾個就排進幾個；沒資料的國家照樣加，花費不估', () => {
    let t = run(run(createTrip({}, P), 'trip.setBasics', { days: 5 }), 'place.choose', { place: 'taiwan' })
    for (const name of ['甲', '乙', '丙', '丁']) t = run(t, 'spot.add', { name, kind: 'must' })
    t = run(t, 'plan.scaffold'); for (const name of ['甲', '乙', '丙', '丁']) expect(t.plan.some((d) => d.items.some((i) => i.title === name))).toBe(true)
    expect((execute(multi([]), 'trip.overview', {}, P).result as Node[]).find((n) => n.id === 'cost')!.value).toContain('不估')
  })
  it('旅行跟著地方和天數取名，改過就不動', () => {
    let t = multi([]); expect(t.name).toBe('羅馬、佛羅倫斯等 3 站 8 天')
    t = run(run(t, 'trip.rename', { name: '蜜月' }), 'trip.setBasics', { days: 9 }); expect(t.name).toBe('蜜月')
  })
})
