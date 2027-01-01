import { describe, expect, it } from 'vitest'
import { ActionError, createTrip, draftMoved, execute, upgrade, type Ctx } from '../src/core/actions'
import { fillDrafts } from '../src/core/helper'
import { specOf } from '../src/core/spec'
import type { Role, Trip, Via } from '../src/core/types'

let n = 0
const ctx = (via: Via = 'screen', role: Role = 'planner'): Ctx => ({ actor: { id: 'me', name: '我', role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const code = (f: () => unknown) => { try { f() } catch (e) { return (e as ActionError).code } return 'ok' }
const state = (t: Trip) => Object.fromEntries(specOf(t).map((f) => [f.id, f.state]))
const src = [{ title: '官網', url: 'https://example.com/a', checkedAt: '2027-01-01' }]
const entry = (o: object = {}) => ({ field: 'entry:japan', title: '日本入境', options: [{ label: '免簽', calls: [{ name: 'entry.set', input: { place: 'japan', visa: '免簽', stay: '90 天' } }], sources: src, ...o }] })
const base = run(run(createTrip({}, ctx()), 'trip.setBasics', { days: 6 }), 'place.choose', { place: 'japan' })
const submit = (t: Trip, drafts: unknown[], via: Via = 'ai') => run(t, 'draft.submit', { drafts }, ctx(via))

describe('AI 填草稿，人決定', () => {
  it('規格說得出每一格的狀態，去哪裡就多哪一國', () => {
    expect(state(base)).toMatchObject({ where: 'settled', people: 'settled', when: 'empty', 'entry:japan': 'empty', move: 'estimate', plan: 'empty' })
    expect(state(run(base, 'stops.set', { stops: [{ place: 'italy', name: '羅馬', nights: 2 }, { place: 'dolomites', name: '山上', nights: 2 }, { place: 'switzerland', name: '琉森', nights: 1 }] }))).toMatchObject({ 'entry:italy': 'empty', 'entry:switzerland': 'empty' })
  })
  it('填了草稿行程不變，採用才寫進去，來源和查詢日期跟著走，一步就能復原', () => {
    const d = submit(base, [entry()])
    expect([d.entry, state(d)['entry:japan'], d.log.at(-1)!.via]).toEqual([{}, 'draft', 'ai'])
    const ok = run(d, 'draft.accept', { picks: [{ id: d.drafts[0]!.id, options: [0] }] })
    expect(ok.entry.japan).toMatchObject({ visa: '免簽', checkedAt: '2027-01-01' }); expect(ok.sources['entry:japan']).toEqual(src); expect(ok.drafts).toEqual([])
    const back = run(ok, 'trip.undo'); expect([back.entry, back.drafts.length]).toEqual([{}, 1])
  })
  it('AI 不能自己採用、定案、分享、邀請、匯出', () => {
    const d = submit(base, [entry()]), id = d.drafts[0]!.id
    for (const [name, input] of [['draft.accept', { picks: [{ id, options: [0] }] }], ['draft.drop', { id }], ['trip.settle', { done: true }], ['share.preview', {}], ['member.invite', {}], ['trip.export', {}]] as const) expect([name, code(() => run(d, name, input, ctx('ai')))]).toEqual([name, 'unknown'])
  })
  it('沒附來源、網址不安全、日期在未來、填錯格子、用別的功能，都不收', () => {
    const bad = [entry({ sources: [] }), entry({ sources: [{ ...src[0], url: 'javascript:alert(1)' }] }), entry({ sources: [{ ...src[0], url: 'http://a.com' }] }), entry({ sources: [{ ...src[0], checkedAt: '2027-02-01' }] }),
      entry({ calls: [{ name: 'entry.set', input: { place: 'korea', visa: 'x' } }] }), entry({ calls: [{ name: 'trip.rename', input: { name: 'x' } }] }), { ...entry(), field: 'entry:korea' },
      { field: 'move', title: '機票', options: [{ label: 'A', calls: [{ name: 'cost.set', input: { key: 'move', low: 1, status: 'booked' } }], sources: src }] },
      { field: 'plan', title: '行程', options: [{ label: 'A', calls: [{ name: 'plan.fill', input: { days: [{ kind: 'main', title: 'x', items: [] }] } }] }] }]
    for (const d of bad) expect(code(() => submit(base, [d]))).toBe('invalid')
    expect(code(() => submit(base, [entry(), bad[0]]))).toBe('invalid')
  })
  it('查不到要說查不到，不會變成沒問題', () => { const t = submit(base, [{ field: 'entry:japan', title: '日本入境', why: '官網打不開', options: [] }]); expect(state(t)['entry:japan']).toBe('notfound'); expect(t.entry).toEqual({}) })
  it('有得選的只能選一個，沒選的也記下來', () => {
    const stay = (label: string, low: number) => ({ label, note: '', calls: [{ name: 'cost.set', input: { key: 'stay', low, status: 'checked' } }], sources: src })
    const t = submit(base, [{ field: 'stay', title: '住哪裡', options: [stay('車站旁', 30000), stay('遠一點', 20000)] }]), id = t.drafts[0]!.id
    expect(code(() => run(t, 'draft.accept', { picks: [{ id, options: [0, 1] }] }))).toBe('invalid')
    const ok = run(t, 'draft.accept', { picks: [{ id, options: [1] }] })
    expect(ok.costs.stay).toMatchObject({ range: [20000, 20000], status: 'checked' }); expect(ok.decisions.at(-1)).toMatchObject({ choice: '遠一點', rejected: '車站旁' })
  })
  it('填好之後人改過同一處，要看過才採用', () => {
    const t = submit(run(base, 'plan.scaffold'), [{ field: 'plan', title: '行程', options: [{ label: 'A', calls: [{ name: 'plan.fill', input: { days: base.plan.concat(Array.from({ length: 6 }, () => ({ kind: 'main', title: 'x', items: [] })) as never) } }] }] }])
    const x = run(t, 'day.update', { id: t.plan[0]!.id, title: '我改的' }), pick = { picks: [{ id: x.drafts[0]!.id, options: [0] }] }
    expect([draftMoved(t, t.drafts[0]!), draftMoved(x, x.drafts[0]!)]).toEqual([false, true])
    expect(code(() => run(x, 'draft.accept', pick))).toBe('stale'); expect(run(x, 'draft.accept', { ...pick, sure: true }).plan[0]!.title).toBe('x')
  })
  it('定案後家人不能採用，AI 也不能再填', () => {
    const t = run(submit(run(base, 'plan.scaffold'), [entry()]), 'trip.settle', { done: true }), fam = (v: Via) => ctx(v, 'companion')
    expect(code(() => run(t, 'draft.accept', { picks: [{ id: t.drafts[0]!.id, options: [0] }] }, fam('screen')))).toBe('forbidden')
    expect(code(() => run(t, 'draft.submit', { drafts: [entry()] }, fam('ai')))).toBe('forbidden')
  })
  it('模擬的 AI 走同一個功能；採用後景點和每天行程就好了，不用再按', () => {
    const osaka = run(base, 'stops.set', { stops: [{ place: 'japan', name: '大阪', nights: 5 }] }), t = submit(osaka, fillDrafts(osaka), 'screen')
    expect(t.drafts.map((d) => [d.field, d.sim])).toEqual([['entry:japan', true], ['spots', true], ['plan', true]])
    const ok = run(t, 'draft.accept', { picks: t.drafts.map((d) => ({ id: d.id, options: d.options.map((_, i) => i).slice(0, d.field === 'spots' ? 9 : 1) })) })
    expect([ok.steps.sights.status, ok.steps.daily.status, ok.plan.length]).toEqual(['done', 'done', 6]); expect(fillDrafts(ok).filter((d) => !d.field.startsWith('meal:'))).toEqual([])
  })
  it('澳門沒有官方依據就說查不到；別國護照不套用台灣的規定', () => {
    const m = run(base, 'place.choose', { place: 'macau' }); expect(fillDrafts(m).find((d) => d.field === 'entry:macau')!.options).toEqual([])
    expect(fillDrafts(run(base, 'trip.setPassport', { passport: '日本' })).some((d) => d.field.startsWith('entry:'))).toBe(false)
  })
  it('給 AI 看的行程沒有紀錄、邀請和回覆；舊存檔打得開', () => {
    const r = execute(base, 'trip.read', {}, ctx('ai')).result as object
    for (const k of ['log', 'invited', 'replies']) expect(r).not.toHaveProperty(k)
    const { drafts: _d, sources: _s, entry: _e, passport: _p, ...old } = base; expect(upgrade(old as Trip)).toMatchObject({ drafts: [], sources: {}, entry: {}, passport: '台灣' })
  })
})
describe('地方的事實', () => {
  const pick = run(createTrip({}, ctx()), 'place.shortlist', { places: ['japan', 'korea'] }), one = { field: 'facts:japan', title: '日本要注意的事', options: [{ label: '末班車', calls: [{ name: 'fact.set', input: { place: 'japan', key: 'lasttrain', tone: 'warn', text: '地鐵約午夜收班' } }], sources: src }] }
  it('比較中的地方也能請 AI 查，來源跟著那一件', () => {
    expect(state(pick)).toMatchObject({ 'facts:japan': 'empty', 'facts:korea': 'empty' })
    const d = submit(pick, [one]), ok = run(d, 'draft.accept', { picks: [{ id: d.drafts[0]!.id, options: [0] }] })
    expect(d.facts).toEqual({}); expect(ok.facts.japan!.lasttrain).toEqual({ tone: 'warn', text: '地鐵約午夜收班', src: src[0] })
  })
  it('不能填到別的地方，也要有來源', () => {
    expect(code(() => submit(pick, [{ ...one, field: 'facts:korea' }]))).toBe('invalid')
    expect(code(() => submit(pick, [{ ...one, options: [{ ...one.options[0]!, sources: [] }] }]))).toBe('invalid')
  })
})

describe('AI 查交通住宿', () => {
  const t = run(base, 'trip.setStart', { start: '2027-04-02' }), stay = specOf(t).find((f) => f.id.startsWith('offer:stay'))!.id, slot = stay.slice(6)
  const o = (title: string, price: number, x: object = {}) => ({ label: title, calls: [{ name: 'offer.add', input: { slot, title, price, ...x } }], sources: src })
  it('知道日期就一段一段查；採用一個，其他留著比，價格算進花費，來源跟著走', () => {
    expect(specOf(t).some((f) => f.id === 'stay')).toBe(false)
    const d = submit(t, [{ field: stay, title: '住哪裡', options: [o('A', 30000), o('B', 20000)] }]); expect(d.offers).toEqual([])
    const ok = run(d, 'draft.accept', { picks: [{ id: d.drafts[0]!.id, options: [1] }] })
    expect(ok.offers.map((x) => [x.title, x.state, x.url])).toEqual([['A', 'idea', src[0]!.url], ['B', 'picked', src[0]!.url]]); expect(ok.costs.stay).toMatchObject({ range: [20000, 20000], status: 'checked' }); expect(state(ok)[stay]).toBe('settled')
    expect(run(d, 'trip.setStart', { start: '2027-05-01' }).drafts).toEqual([])
  })
  it('填錯段、沒附來源不收；示範的採用了也不算查到', () => {
    expect(code(() => submit(t, [{ field: stay, title: 'x', options: [{ ...o('A', 1), calls: [{ name: 'offer.add', input: { slot: 'go', title: 'A', price: 1 } }] }] }]))).toBe('invalid')
    expect(code(() => submit(t, [{ field: stay, title: 'x', options: [{ ...o('A', 1), sources: [] }] }]))).toBe('invalid')
    const d = submit(t, fillDrafts(t), 'screen'), x = d.drafts.find((y) => y.field === stay)!
    expect(run(d, 'draft.accept', { picks: [{ id: x.id, options: [0] }] }).costs.stay).toEqual(t.costs.stay)
  })
})
