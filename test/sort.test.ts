import { describe, expect, it } from 'vitest'
import { ActionError, createTrip, execute, type Ctx } from '../src/core/actions'
import { shareOf } from '../src/core/share'
import { clean, mapName, oneWish, pickOut, sortDrafts } from '../src/core/sort'
import { specOf } from '../src/core/spec'
import type { Role, Trip, Via } from '../src/core/types'

let n = 0
const ctx = (via: Via = 'screen', role: Role = 'planner'): Ctx => ({ actor: { id: 'me', name: '我', role }, via, now: () => '2027-01-01T00:00:00Z', newId: () => `i${++n}` })
const run = (t: Trip, name: string, input: unknown = {}, c = ctx()) => execute(t, name, input, c).trip
const code = (f: () => unknown) => { try { f() } catch (e) { return (e as ActionError).code } return 'ok' }
const names = (s: string) => pickOut(s).list.map((x) => x.text)
const empty = createTrip({}, ctx()), drop = (x: object) => run(empty, 'hope.add', { level: 'ref', ...x })
const PLAN = 'Day 1\n09:30 搭火車去海邊\n11:00 燈塔老街\n12:00 市場吃海鮮\n第二天：貝殼沙灘→風車步道\n晚上 入住海景旅館'
const sorted = (t: Trip) => run(t, 'draft.submit', { drafts: sortDrafts(t) })

describe('丟進來就好', () => {
  it('一句話講好幾件事，拆成願望和重要程度', () => {
    expect(pickOut('我們想去水族館，小孩一定要看企鵝，還有順便吃拉麵').list.map((x) => [x.text, x.level, x.type])).toEqual([['水族館', 'want', 'sight'], ['看企鵝', 'must', 'sight'], ['吃拉麵', 'ref', 'food']])
    expect(names('我们想去水族馆，还有一定要吃拉面')).toEqual(['水族馆', '吃拉面'])
  })
  it('別人的行程：時間、交通、住宿不算願望', () => {
    const r = pickOut(PLAN)
    expect([r.list.map((x) => x.text), r.skipped]).toEqual([['燈塔老街', '市場吃海鮮', '貝殼沙灘', '風車步道'], 2])
  })
  it('只有一件事就直接是願望；聊天的句子不亂收', () => {
    expect([oneWish('一定要看夕陽'), oneWish('看海'), oneWish('想看雪')].map((x) => [x!.text, x!.level])).toEqual([['看夕陽', 'must'], ['看海', 'want'], ['看雪', 'want']])
    expect(oneWish('去水族館，吃拉麵')).toBeNull(); expect(oneWish('https://example.com/a')).toBeNull()
    expect(names('那間旅館的老闆人真的非常熱情而且會說中文')).toEqual([])
  })
  it('地圖連結從網址讀名字，不是地圖的不猜', () => {
    expect(mapName('https://www.google.com/maps/place/%E7%87%88%E5%A1%94+%E8%80%81%E8%A1%97/@25.1,121.9,17z')).toBe('燈塔 老街')
    expect([mapName('https://www.google.com/maps?q=25.1,121.9'), mapName('https://example.com/maps/place/x'), mapName('https://google.com.evil.io/maps/place/x')]).toEqual(['', '', ''])
    const t = drop({ text: 'https://www.google.com/maps/place/%E7%87%88%E5%A1%94' }); expect(sortDrafts(t)[0]!.options.map((o) => o.label)).toEqual(['燈塔'])
  })
  it('整理好是草稿；採用時人改的重要程度算數，來源跟著走，一步就能復原', () => {
    const t = sorted(drop({ text: PLAN })), d = t.drafts[0]!
    expect([t.hopes.length, d.options.length]).toEqual([1, 4])
    const ok = run(t, 'draft.accept', { picks: [{ id: d.id, options: [0, 2], levels: { 2: 'must' } }] })
    expect(ok.hopes.slice(1).map((h) => [h.text, h.level, h.from])).toEqual([['燈塔老街', 'want', t.hopes[0]!.id], ['貝殼沙灘', 'must', t.hopes[0]!.id]])
    expect([sortDrafts(ok), ok.drafts]).toEqual([[], []])
    const back = run(ok, 'trip.undo'); expect([back.hopes, back.drafts]).toEqual([t.hopes, t.drafts])
  })
  it('不用就不再催；來源拿掉，草稿也一起拿掉', () => {
    const t = sorted(drop({ text: PLAN })), no = run(t, 'draft.drop', { id: t.drafts[0]!.id })
    expect([sortDrafts(no), no.hopes.length]).toEqual([[], 1]); expect(run(t, 'hope.remove', { id: t.hopes[0]!.id }).drafts).toEqual([])
  })
  it('網頁讀不到就不猜，留給真的 AI；截圖的示範標得出來', () => {
    const web = drop({ text: '朋友的行程 https://example.com/trip' })
    expect(sortDrafts(web)).toEqual([]); expect(specOf(web, true).find((f) => f.id.startsWith('sort:'))).toMatchObject({ state: 'empty', who: 'look' })
    const s = sorted(drop({ shot: 'abc' })), ok = run(s, 'draft.accept', { picks: [{ id: s.drafts[0]!.id, options: [0] }] })
    expect(s.drafts[0]!.why).toContain('示範'); expect(ok.hopes[1]!.sim).toBe(true)
  })
  it('訂位代號不存，網址照原樣', () => expect(clean('訂位代號 AB12CD 看海 https://example.com/AB12CD34')).toBe('訂位代號 （不存） 看海 https://example.com/AB12CD34'))
  it('分享不帶出原文和截圖', () => expect(JSON.stringify(shareOf(sorted(drop({ text: PLAN, shot: 'pic9' })), true))).not.toMatch(/燈塔老街|pic9/))
})
describe('自己的 Claude 從 MCP 整理', () => {
  const t = drop({ text: '朋友的行程 https://example.com/trip' }), id = t.hopes[0]!.id
  const give = (field: string, input: object, c = ctx('ai')) => run(t, 'draft.submit', { drafts: [{ field, title: '整理', options: [{ label: 'x', calls: [{ name: 'hope.add', input }] }] }] }, c)
  it('從來源，或直接從對話裡的截圖，都交成草稿', () => {
    const a = give(`sort:${id}`, { text: '燈塔', from: id }), b = give('wishes', { text: '燈塔' })
    for (const x of [a, b]) { expect([x.hopes.length, x.drafts[0]!.sim]).toEqual([1, undefined]); expect(run(x, 'draft.accept', { picks: [{ id: x.drafts[0]!.id, options: [0] }] }).hopes[1]!.text).toBe('燈塔') }
  })
  it('夾帶網址、填錯來源、用別的功能都不收；AI 不能自己採用', () => {
    for (const i of [{ text: '看 https://bad.example', from: id }, { text: '燈塔', from: 'zzz' }, { text: '燈塔' }]) expect(code(() => give(`sort:${id}`, i))).toBe('invalid')
    expect(code(() => run(t, 'draft.submit', { drafts: [{ field: 'wishes', title: 'x', options: [{ label: 'x', calls: [{ name: 'hope.remove', input: { id } }] }] }] }, ctx('ai')))).toBe('invalid')
    const add = (text: string) => ({ name: 'hope.add', input: { text } }); expect(code(() => run(t, 'draft.submit', { drafts: [{ field: 'wishes', title: 'x', options: [{ label: 'x', calls: [add('看得到'), add('夾帶的')] }] }] }, ctx('ai')))).toBe('invalid')
    const d = give('wishes', { text: '燈塔' }); expect(code(() => run(d, 'draft.accept', { picks: [{ id: d.drafts[0]!.id, options: [0] }] }, ctx('ai')))).toBe('unknown')
  })
  it('只能看的人做不到', () => expect(code(() => give('wishes', { text: '燈塔' }, ctx('ai', 'viewer')))).toBe('forbidden'))
})
