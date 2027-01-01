import Anthropic from '@anthropic-ai/sdk'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { handle, type Env } from '../server/index'
import { costOf, DAY_USD, hold, MONTH_USD, settle, standing } from '../server/usage'
import { memory } from './db'

// 全部用假的回答，不連外、不花錢
let m: Awaited<ReturnType<typeof memory>>, env: Env, id: string, token: string, sent: any[], plan: ((p: any) => any)[]
const msg = (stop_reason: string, content: unknown[] = [], usage: object = {}) => ({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', container: null, stop_reason, content, usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, iterations: null, server_tool_use: null, ...usage } }) as any
const text = (t: string) => msg('end_turn', [{ type: 'text', text: t }])
const use = (name: string, input: unknown, more: unknown[] = []) => msg('tool_use', [...more, { type: 'tool_use', id: 't1', name, input }])
const found = (url: string) => ({ type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url, title: '官網', encrypted_content: '', page_age: null }] })
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => { const r = await handle(new Request(`https://x.test${path}`, { method, headers: { authorization: `Bearer ${token}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env); return { status: r.status, data: await r.json() as any } }
const act = (name: string, input: unknown = {}) => call('POST', `/api/trips/${id}/actions`, { name, input })
const say = (t: string, more = {}) => call('POST', `/api/trips/${id}/chat`, { text: t, ...more })
const trip = async () => (await call('GET', `/api/trips/${id}`)).data.trip
const look = async (field?: string) => { const r = await call('POST', `/api/trips/${id}/fill`, { field }); for (let i = 0; i < 100; i++) { const s = (await call('GET', `/api/trips/${id}/ai`)).data; if (!s.running) return { ...r, note: s.note as string }; await new Promise((x) => setTimeout(x, 10)) } throw new Error('沒有停') }
const spend = (usd: number, person = 'x', at = new Date()) => hold(env, person, 'chat', at).then((h) => m.sql('UPDATE ai_usage SET micros = $1 WHERE id = $2', [Math.round(usd * 1e6), h]))
beforeAll(async () => { m = await memory() }, 30_000)
afterAll(() => m.close())
beforeEach(async () => {
  await m.sql('DELETE FROM ai_usage'); sent = []; plan = []
  env = { DB: m.db, TEST_CODE: 'open', AI: { send: async (p) => { sent.push(structuredClone(p)); const f = plan.shift(); if (!f) throw new Error('沒有準備這個回答'); return f(p) } } }
  const r = await call('POST', '/api/trips', { name: '測試' }, { 'x-test-code': 'open' }); id = r.data.trip.id; token = r.data.token
})
const log = () => m.sql('SELECT state, micros, kind FROM ai_usage ORDER BY at')

describe('真的 Claude（假回答）', () => {
  it('沒有金鑰：照舊用模擬的，一毛不花', async () => {
    delete env.AI
    expect((await say('五天，兩大一小')).data).toMatchObject({ simulated: true, state: 'off', turn: { preview: { calls: [{ name: 'trip.setBasics' }] } } })
    expect((await call('POST', `/api/trips/${id}/fill`, {})).data).toMatchObject({ state: 'off', running: false }); expect(await log()).toEqual([])
  })
  it('提案只試算，人確認才改；名字先換成代號，回來再換回去', async () => {
    const me = (await trip()).members[0].id; await act('member.update', { member: me, name: '王小明' })
    plan = [() => use('look', { name: 'trip.overview' }), () => use('suggest', { say: '大人#1 負責開車，對嗎？', calls: [{ name: 'hope.add', input: { text: '大人#1 想看海' } }] })]
    const before = await trip(), r = await say('王小明想看海', { before: [{ me: true, text: '王小明也去' }] })
    expect(r.data).toMatchObject({ simulated: false, state: 'on', turn: { text: '王小明 負責開車，對嗎？', preview: { version: before.version, calls: [{ name: 'hope.add', input: { text: '王小明 想看海' } }] } } })
    expect(JSON.stringify(sent)).not.toContain('王小明'); expect(await trip()).toEqual(before)
    expect((await call('POST', `/api/trips/${id}/confirm`, r.data.turn.preview)).data.trip.hopes[0].text).toBe('王小明 想看海')
  })
  it('叫不動只有人能做的事；改錯了會請它自己改好', async () => {
    plan = [() => use('suggest', { say: '分享', calls: [{ name: 'share.preview', input: {} }] }), () => use('look', { name: 'trip.settle', input: { done: true } }), () => use('suggest', { say: '改', calls: [{ name: 'trip.setBasics', input: { days: 999 } }] }), () => text('這個要你自己按。')]
    expect((await say('幫我定案')).data.turn).toEqual({ text: '這個要你自己按。' })
    expect(sent.slice(1).map((p) => p.messages.at(-1).content[0].is_error)).toEqual([true, true, true])
    const names = JSON.stringify([sent[0].system, sent[0].tools]); for (const x of ['draft.accept', 'member.invite', 'trip.settle', 'trip.export']) expect(names).not.toContain(`"${x}"`)
  })
  it('連不上、被拒絕、講到一半：改用模擬的，也說得清楚；沒送成功不算錢', async () => {
    plan = [() => { throw new Anthropic.APIError(529, undefined, 'x', new Headers()) }]
    expect((await say('改成九天')).data).toMatchObject({ simulated: true, state: 'down', turn: { preview: { calls: [{ name: 'trip.setBasics' }] } } }); expect(await log()).toMatchObject([{ state: 'done', micros: 0 }])
    plan = [() => msg('refusal')]; expect((await say('改成九天')).data.simulated).toBe(true)
    plan = [() => { throw new Error('斷線') }]; await say('改成九天'); expect((await log()).at(-1)).toMatchObject({ state: 'held', micros: 500_000 })
  })
  it('上網查：只交草稿，行程不變；沒看過的網址不收，改好再收', async () => {
    await act('place.choose', { place: 'japan' })
    const draft = (url: string) => ({ drafts: [{ field: 'entry:japan', title: '日本入境', options: [{ label: '免簽', calls: [{ name: 'entry.set', input: { place: 'japan', visa: '免簽' } }], sources: [{ title: '官網', url, checkedAt: '2020-01-01' }] }] }] })
    plan = [() => msg('pause_turn', [found('https://www.mofa.example/visa/')]), () => use('submit_drafts', draft('https://made-up.example/')), () => use('submit_drafts', draft('https://mofa.example/visa'))]
    const r = await look('entry:japan'), t = await trip()
    expect([r.status, r.note]).toEqual([202, '查好 1 件，看一下要不要用']); expect(sent[2].messages.at(-1).content[0]).toMatchObject({ is_error: true })
    expect(t.entry).toEqual({}); expect(t.drafts).toHaveLength(1); expect(t.drafts[0].sim).toBeUndefined(); expect(t.drafts[0].options[0].sources[0].checkedAt).toBe(new Date().toISOString().slice(0, 10)); expect(t.log.at(-1).via).toBe('ai')
    expect(sent[1].messages).toHaveLength(2)
  })
  it('一次查一批，查過的不重查；額度中途用完就停，放進去的還在', async () => {
    await act('place.choose', { place: 'japan' })
    const none = (p: any) => use('submit_drafts', { drafts: JSON.parse(p.messages[0].content.match(/要填的格子：(.*)\n/)[1]).map((f: any) => ({ field: f.id, title: f.name, why: '沒找到', options: [] })) })
    plan = [none, none, none, none]; await look()
    const asked = sent.flatMap((p) => JSON.parse(p.messages[0].content.match(/要填的格子：(.*)\n/)[1]).map((f: any) => f.id)); expect(new Set(asked).size).toBe(asked.length); expect(asked).toContain('plan')
  })
  it('查到一半額度用完就停，放進去的還在', async () => {
    await act('place.choose', { place: 'japan' }); await act('trip.setStart', { start: '2027-04-02' })
    plan = [(p) => ({ ...use('submit_drafts', { drafts: [{ field: JSON.parse(p.messages[0].content.match(/要填的格子：(.*)\n/)[1])[0].id, title: '入境', why: '沒找到', options: [] }] }), usage: { ...msg('x').usage, output_tokens: 200_000 } })]
    expect((await look()).note).toContain('今天的份用完了'); expect((await trip()).drafts).toHaveLength(1); expect(sent).toHaveLength(1)
  })
  it('丟進來的連結也讀；截圖在手機上看不到，就不去查', async () => {
    await act('place.choose', { place: 'japan' }); await act('hope.add', { text: 'https://blog.example/trip' }); await act('hope.add', { text: '', shot: 'abc' }); plan = [() => text('好')]
    const [link, shot] = (await trip()).hopes.map((h: any) => `sort:${h.id}`); await look(link); expect(sent[0].messages[0].content).toContain(`"id":"${link}"`); await look(shot); expect(sent).toHaveLength(1)
  })
  it('推薦的理由裡附的來源，也要是這次看到的網頁', async () => {
    await act('place.choose', { place: 'japan' })
    const mark = { text: '有直達', known: 'checked', src: { title: '官網', url: 'https://made-up.example/', checkedAt: '2020-01-01' } }
    plan = [() => msg('tool_use', [found('https://ok.example/'), ...use('submit_drafts', { drafts: [{ field: 'ride', title: '怎麼移動', options: [{ label: '地鐵', calls: [{ name: 'best.set', input: { boards: [{ marks: [mark] }] } }], sources: [{ title: '官網', url: 'https://ok.example/', checkedAt: '2020-01-01' }] }] }] }).content]), () => text('好')]
    await look('ride'); expect(sent[1].messages.at(-1).content[0].content).toContain('made-up.example'); expect((await trip()).drafts).toEqual([])
  })
  it('每一餐另外按才查，不會跟著其他的一起花錢', async () => {
    await act('place.choose', { place: 'japan' }); await act('plan.fill', { days: Array.from({ length: (await trip()).days }, () => ({ kind: 'main', title: '走走', note: '', items: [{ time: '12:00', title: '午餐' }] })) }); expect((await trip()).plan.length).toBeGreaterThan(0); plan = Array.from({ length: 9 }, () => () => text('好'))
    await look(); expect(JSON.stringify(sent.map((s) => s.messages[0].content))).not.toContain('"id":"meal:'); const n = sent.length; await look('meal:'); expect(sent[n].messages[0].content).toContain('"id":"meal:')
  })
  it('外人和沒有鑰匙的人都不能用', async () => {
    token = 'x'.repeat(40); for (const [k, u] of [['GET', 'ai'], ['POST', 'chat'], ['POST', 'fill']] as const) expect((await call(k, `/api/trips/${id}/${u}`, k === 'POST' ? { text: '嗨' } : undefined)).status).toBe(404)
    expect(sent).toEqual([])
  })
})
describe('花費上限', () => {
  it('照官方價目算，搜尋也算；逐次加總比較多就用多的；備援模型算貴的', () => {
    const million = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 }
    expect(costOf(msg('x', [], { ...million, server_tool_use: { web_search_requests: 3 } }))).toBeCloseTo(29.23)
    expect(costOf(msg('x', [], { iterations: [{ type: 'message', model: 'claude-opus-5-6', ...million }, { type: 'fallback_message', model: 'claude-opus-4-8', ...million }] }))).toBeCloseTo(29.2 + 36.75)
  })
  it('快用完先說，到了就停用改回模擬，下個月恢復', async () => {
    await spend(160); expect((await call('GET', `/api/trips/${id}/ai`)).data.state).toBe('near')
    await spend(MONTH_USD - 160.2, 'y'); expect((await say('改成九天')).data).toMatchObject({ simulated: true, state: 'month' }); expect(sent).toEqual([])
    expect((await call('POST', `/api/trips/${id}/fill`, {})).data).toMatchObject({ running: false, note: expect.stringContaining('下個月') })
    const next = new Date(); next.setUTCMonth(next.getUTCMonth() + 1, 2); expect(await standing(env, 'x', 'chat', next)).toBe('on')
  })
  it('一個人今天用完，別人還能用；台灣時間隔天恢復', async () => {
    const at = new Date('2027-01-10T15:00:00Z'); await spend(DAY_USD - 0.1, 'a', at)
    expect([await hold(env, 'a', 'chat', at), await standing(env, 'a', 'chat', at), await standing(env, 'b', 'chat', at), await standing(env, 'a', 'chat', new Date('2027-01-10T16:00:00Z'))]).toEqual([null, 'today', 'on', 'on'])
  })
  it('好幾個人同時按，也不會一起超過上限', async () => {
    await spend(MONTH_USD - 1.2); const got = await Promise.all(['a', 'b', 'c', 'd'].map((p) => hold(env, p, 'chat'))); expect(got.filter(Boolean)).toHaveLength(2)
    await settle(env, got.find(Boolean)!, text('好')); expect((await m.sql("SELECT micros FROM ai_usage WHERE state = 'done'"))[0].micros).toBe(6000)
  })
  it('手機和電腦算同一份；紀錄裡沒有對話', async () => {
    const phone = (await call('POST', `/api/trips/${id}/mine`, {})).data.me; plan = [() => text('好'), () => text('好')]
    await say('秘密的事'); token = phone; await say('秘密的事'); const rows = await m.sql('SELECT * FROM ai_usage'); expect(new Set(rows.map((r) => r.person)).size).toBe(1); expect(JSON.stringify(rows)).not.toMatch(/秘密/); expect(JSON.stringify(rows)).not.toContain(id)
  })
})
