import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { handle, type Env } from '../server/index'
import { migrate } from '../server/pg'
import { memory, migrations } from './db'

let m: Awaited<ReturnType<typeof memory>>, env: Env, id: string, token: string
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await handle(new Request(`https://x.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env)
  return { status: r.status, data: await r.json() as any }
}
const auth = (t = token) => ({ authorization: `Bearer ${t}` })
const act = (name: string, input: unknown = {}, t = token) => call('POST', `/api/trips/${id}/actions`, { name, input }, auth(t))
const trip = async () => (await call('GET', `/api/trips/${id}`, undefined, auth())).data.trip
beforeAll(async () => { m = await memory() }, 30_000)
afterAll(() => m.close())
beforeEach(async () => {
  env = { DB: m.db, TEST_CODE: 'open' }
  const r = await call('POST', '/api/trips', { name: '測試' }, { 'x-test-code': 'open' })
  expect(r.status).toBe(201); id = r.data.trip.id; token = r.data.token
})
describe('伺服器', () => {
  it('修改存得住，紀錄跟著增加，可以復原', async () => {
    expect((await act('trip.setBasics', { days: 9 })).data.trip.days).toBe(9)
    expect((await trip()).log).toHaveLength(2)
    await act('trip.undo')
    expect(await trip()).toMatchObject({ days: 5, version: 3 }); expect((await trip()).log).toHaveLength(3)
  })
  it('沒有通行碼不能建立', async () => {
    expect((await call('POST', '/api/trips', {})).status).toBe(403)
    env.TEST_CODE = undefined
    expect((await call('POST', '/api/trips', {}, { 'x-test-code': '' })).status).toBe(403)
  })
  it('鑰匙不對和行程不存在，答案一樣', async () => {
    const a = await call('GET', `/api/trips/${id}`, undefined, auth('x'.repeat(40))), b = await call('GET', '/api/trips/nope', undefined, auth()), c = await call('GET', `/api/trips/${id}`)
    expect(a).toEqual(b); expect(b).toEqual(c); expect(a.status).toBe(404)
  })
  const guest = async () => { const member = (await trip()).members[1].id; const r = await call('POST', `/api/trips/${id}/invites`, { member }, auth()); expect(r.status).toBe(201); return { member, t: r.data.token as string } }
  it('家人的連結：能一起編，定案、邀請和分享只有開團的人能做', async () => {
    const { member, t } = await guest()
    expect((await call('GET', `/api/trips/${id}`, undefined, auth(t))).data.me).toEqual({ id: member, role: 'companion' })
    expect((await act('trip.reply', { ok: true }, t)).data.trip.replies[member].ok).toBe(true)
    expect((await act('trip.setBasics', { days: 2 }, t)).status).toBe(200); expect((await act('trip.settle', { done: true }, t)).status).toBe(403)
    expect((await act('hope.add', { text: '看海' }, t)).status).toBe(200)
    expect((await trip()).log.at(-1)).toMatchObject({ by: '大人 2', role: 'companion', via: 'screen' })
    expect((await call('POST', `/api/trips/${id}/invites`, { member }, auth(t))).status).toBe(403)
    for (const k of ['GET', 'POST', 'DELETE']) expect((await call(k, `/api/trips/${id}/shares`, k === 'POST' ? {} : undefined, auth(t))).status).toBe(403)
  })
  it('收回後舊連結打不開，再邀請也不會復活；拿掉這個人也一樣', async () => {
    const { member, t } = await guest(), open = async (k: string) => (await call('GET', `/api/trips/${id}`, undefined, auth(k))).status
    const again = (await guest()).t
    expect([await open(t), await open(again)]).toEqual([200, 200])
    await act('member.uninvite', { member }); expect([await open(t), await open(again)]).toEqual([404, 404])
    await new Promise((r) => setTimeout(r, 5))
    const fresh = (await guest()).t; expect([await open(t), await open(fresh)]).toEqual([404, 200])
    await act('trip.setBasics', { adult: 1 }); expect(await open(fresh)).toBe(404)
  })
  it('分享連結：只有去掉個資的那一份，之後的修改不會公開，可以收回', async () => {
    const me = (await trip()).members[0].id
    await act('member.update', { member: me, name: '王小明', needs: ['會過敏'] }); await act('trip.rename', { name: '王小明的旅行' })
    const s = (await call('POST', `/api/trips/${id}/shares`, {}, auth())).data.token
    await act('trip.rename', { name: '後來改的' })
    const see = (k = 'GET') => call(k, '/api/shared', undefined, auth(s)), r = await see()
    expect(r.data.shared.name).toBe('大人的旅行'); expect(JSON.stringify(r.data)).not.toMatch(/王小明|會過敏|"log"|"members"/)
    expect((await call('GET', `/api/trips/${id}`, undefined, auth(s))).status).toBe(404)
    await see('POST'); expect((await call('GET', `/api/trips/${id}/shares`, undefined, auth())).data).toEqual({ links: 1, copies: 1 })
    expect((await call('DELETE', `/api/trips/${id}/shares`, undefined, auth())).data.links).toBe(0); expect((await see()).status).toBe(404)
    expect(JSON.stringify(await m.sql('SELECT * FROM shares'))).not.toContain(s)
  })
  it('同時改不會蓋掉別人', async () => {
    const r = await Promise.all(['甲', '乙', '丙'].map((text) => act('hope.add', { text })))
    expect(r.map((x) => x.status)).toEqual([200, 200, 200])
    expect((await trip()).hopes.map((h: any) => h.text).sort()).toEqual(['丙', '乙', '甲'].sort())
    expect((await trip()).version).toBe(4)
  })
  it('兩個人改同一處：後到的先看一眼；改不同處都留著', async () => {
    const { t } = await guest(), last = async () => (await trip()).log.at(-1).id, v = await last(), n = (await trip()).version
    const put = (wishes: string[], k: string, seen: string) => call('POST', `/api/trips/${id}/actions`, { name: 'trip.setBasics', input: { wishes }, seen }, auth(k))
    expect((await put(['sea'], t, v)).status).toBe(200); const r = await put(["spa"], token, v)
    expect(r.status).toBe(409); expect((await trip()).wishes).toEqual(['sea']); expect((await put(["spa"], token, await last())).status).toBe(200)
    expect((await call('GET', `/api/trips/${id}?have=${n + 2}`, undefined, auth())).data).toMatchObject({ same: true })
  })
  it('失敗時什麼都沒改，錯誤代碼分清楚', async () => {
    const before = await trip()
    expect((await act('trip.setBasics', { days: 999 })).status).toBe(400)
    expect((await act('station.confirm', { station: 'pick' })).status).toBe(422)
    expect((await act('nope')).status).toBe(404)
    expect((await call('POST', `/api/trips/${id}/actions`, { name: 'hope.add', input: { text: 'x'.repeat(70_000) } }, auth())).status).toBe(413)
    expect(await trip()).toEqual(before)
  })
  it('網路斷掉重送同一個修改，只算一次', async () => {
    const body = { name: 'hope.add', input: { text: '看海' }, seed: 'abcdefgh1234' }
    for (let i = 0; i < 2; i++) expect((await call('POST', `/api/trips/${id}/actions`, body, auth())).status).toBe(200)
    expect((await trip()).hopes).toHaveLength(1); expect((await trip()).version).toBe(2)
    expect((await call('POST', `/api/trips/${id}/actions`, { ...body, seed: '%' }, auth())).status).toBe(400)
  })
  it('確認 AI 的提案：整批寫入並標明是 AI，行程變過就要重看', async () => {
    const send = (calls: unknown, version: number) => call('POST', `/api/trips/${id}/confirm`, { calls, version }, auth())
    const calls = [{ name: 'trip.setBasics', input: { days: 4 } }, { name: 'hope.add', input: { text: '看海' } }]
    expect((await send(calls, 1)).data.version).toBe(3)
    expect((await trip()).log.slice(-2).map((l: any) => l.via)).toEqual(['ai', 'ai'])
    expect((await send(calls, 1)).status).toBe(409)
    expect((await send([...calls, { name: 'item.remove', input: { id: 'x' } }], 3)).status).toBe(400)
    expect((await send([{ name: 'trip.export', input: {} }], 3)).status).toBe(404)
    expect((await trip()).version).toBe(3)
  })
  it('刪除整趟，紀錄、鑰匙和分享一起刪，家人不能刪', async () => {
    const { t } = await guest(); await call('POST', `/api/trips/${id}/shares`, {}, auth())
    expect((await call('DELETE', `/api/trips/${id}`, undefined, auth(t))).status).toBe(403)
    expect((await call('DELETE', `/api/trips/${id}`, undefined, auth())).status).toBe(200)
    for (const x of ['trips', 'trip_log', 'access', 'shares']) expect(await m.sql(`SELECT 1 FROM ${x} WHERE ${x === 'trips' ? 'id' : 'trip_id'} = $1`, [id])).toEqual([])
  })
  it('資料庫不存鑰匙原文，紀錄不能改', async () => {
    expect(JSON.stringify(await m.sql('SELECT * FROM access'))).not.toContain(token)
    await expect(m.sql('UPDATE trip_log SET entry = $1', ['{}'])).rejects.toThrow('append-only')
  })
  it('重新啟動不會重複套用資料庫格式，也不動資料', async () => {
    await migrate(m.borrow, migrations())
    expect((await trip()).version).toBe(1)
  })
  const rpc = async (key: string | undefined, method: string, params: unknown = {}, more: Record<string, string> = {}) => {
    const r = await handle(new Request('https://x.test/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25', ...(key ? auth(key) : {}), ...more }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), env)
    const t = await r.text(); return { status: r.status, data: JSON.parse(t.match(/^data: (.*)$/m)?.[1] ?? (t || '{}')) }
  }
  const tool = async (key: string, name: string, args: unknown = {}) => { const r = (await rpc(key, 'tools/call', { name, arguments: args })).data.result; return { bad: !!r.isError, v: r.content[0].text as string } }
  const aiKey = async (t = token) => (await call('POST', `/api/trips/${id}/ai-key`, {}, auth(t))).data.token as string
  it('AI 從 MCP 進來：看規格、讀行程、交草稿，行程不變', async () => {
    await act('place.choose', { place: 'japan' }); const key = await aiKey()
    expect((await rpc(key, 'tools/list')).data.result.tools.map((t: any) => t.name)).toEqual(['list_missing', 'read_trip', 'read_spec', 'submit_drafts'])
    expect(JSON.parse((await tool(key, 'list_missing')).v).map((f: any) => f.id)).toContain('entry:japan')
    expect(JSON.parse((await tool(key, 'read_spec', { fields: ['entry:japan'] })).v).actions.map((a: any) => a.name)).toEqual(['entry.set'])
    const o = { label: '免簽', calls: [{ name: 'entry.set', input: { place: 'japan', visa: '免簽' } }] }
    expect(await tool(key, 'submit_drafts', { drafts: [{ field: 'entry:japan', title: '日本入境', options: [o] }] })).toMatchObject({ bad: true })
    expect((await tool(key, 'submit_drafts', { drafts: [{ field: 'entry:japan', title: '日本入境', options: [{ ...o, sources: [{ title: '官網', url: 'https://a.example/', checkedAt: '2027-01-01' }] }] }] })).bad).toBe(false)
    const t = await trip(); expect([t.entry, t.drafts.length, t.log.at(-1).via]).toEqual([{}, 1, 'ai'])
  })
  it('AI 的鑰匙只能走 MCP，畫面的鑰匙也不能走 MCP；收回、換新、網頁來的都擋', async () => {
    const key = await aiKey()
    expect((await call('GET', `/api/trips/${id}`, undefined, auth(key))).status).toBe(404); expect((await act('trip.rename', { name: 'x' }, key)).status).toBe(404); expect((await call('POST', `/api/trips/${id}/ai-key`, {}, auth(key))).status).toBe(404)
    expect([(await rpc(token, 'tools/list')).status, (await rpc(undefined, 'tools/list')).status, (await rpc(key, 'tools/list', {}, { origin: 'https://evil.example' })).status]).toEqual([401, 401, 403])
    const next = await aiKey(); expect([(await rpc(key, 'tools/list')).status, (await rpc(next, 'tools/list')).status]).toEqual([401, 200])
    await call('DELETE', `/api/trips/${id}/ai-key`, undefined, auth()); expect((await rpc(next, 'tools/list')).status).toBe(401)
  })
  it('家人被收回邀請，他的 AI 也一起進不來', async () => {
    const { member, t } = await guest(), key = await aiKey(t); expect((await rpc(key, 'tools/list')).status).toBe(200)
    await act('member.uninvite', { member }); expect(await tool(key, 'list_missing')).toEqual({ bad: true, v: '找不到這趟旅行' })
  })

  const keep = (t = token, me?: string, trip = id) => call('POST', `/api/trips/${trip}/mine`, {}, { ...auth(t), ...(me ? { 'x-me': me } : {}) })
  const person = async () => (await keep()).data.me as string
  const ids = async (me: string) => ((await call('GET', '/api/me/trips', undefined, auth(me))).data.trips as { id: string }[]).map((t) => t.id)
  const pair = async (me: string) => (await call('POST', '/api/me/code', {}, auth(me))).data.code as string
  const claim = (code: string, me?: string) => call('POST', '/api/me/claim', { code }, me ? { 'x-me': me } : {})
  const another = async () => (await call('POST', '/api/trips', { name: '第二趟' }, { 'x-test-code': 'open' })).data as { trip: { id: string }; token: string }
  it('手機和電腦看到同一批：號碼只能用一次，會過期，原本各自的旅行合在一起', async () => {
    const phone = await person(), b = await another(), pc = (await keep(b.token, undefined, b.trip.id)).data.me as string
    expect([await ids(phone), await ids(pc)]).toEqual([[id], [b.trip.id]])
    const code = await pair(phone), r = await claim(`${code.slice(0, 5).toLowerCase()}-${code.slice(5)}`, pc); expect(r.status).toBe(201)
    for (const k of [phone, pc, r.data.me]) expect((await ids(k)).sort()).toEqual([id, b.trip.id].sort())
    expect((await claim(code)).status).toBe(404)
    const old = await pair(phone); await m.sql("UPDATE people_keys SET created_at = '2020-01-01T00:00:00.000Z' WHERE kind = 'code'"); expect((await claim(old)).status).toBe(404)
    // 直接用裝置的鑰匙開行程，是同一個人、同樣的權限
    const open = await call('GET', `/api/trips/${id}`, undefined, auth(pc)); expect(open.data.me.role).toBe('planner'); expect((await act('trip.rename', { name: '電腦改的' }, pc)).status).toBe(200)
    expect(JSON.stringify(await m.sql('SELECT * FROM people_keys'))).not.toContain(phone)
  })
  it('登出其他裝置：別台、AI、以前每一趟的鑰匙都失效，只留這一台', async () => {
    const phone = await person(), lost = (await claim(await pair(phone))).data.me as string, ai = (await call('POST', '/api/me/ai-key', {}, auth(phone))).data.token as string
    expect((await call('DELETE', '/api/me/devices', undefined, auth(phone))).status).toBe(200)
    const see = async (k: string) => (await call('GET', `/api/trips/${id}`, undefined, auth(k))).status
    expect([await see(phone), await see(lost), await see(token), (await rpc(ai, 'tools/list')).status]).toEqual([200, 404, 404, 401])
    expect((await call('GET', '/api/me/trips', undefined, auth(lost))).status).toBe(401); expect((await keep(phone, lost)).status).toBe(401)
  })
  it('接一次 AI 就看得到自己的每一趟，好幾趟時要說哪一趟；別人的看不到', async () => {
    const me = await person(), key = (await call('POST', '/api/me/ai-key', {}, auth(me))).data.token as string
    expect((await tool(key, 'list_missing')).bad).toBe(false)
    const b = await another(), c = await another(); await keep(b.token, me, b.trip.id)
    expect(JSON.parse((await tool(key, 'list_trips')).v).map((t: any) => t.name).sort()).toEqual(['測試', '第二趟'])
    expect((await tool(key, 'list_missing')).v).toContain('list_trips'); expect(JSON.parse((await tool(key, 'read_trip', { trip: b.trip.id })).v).name).toBe('第二趟')
    expect(await tool(key, 'read_trip', { trip: c.trip.id })).toEqual({ bad: true, v: '找不到這趟旅行' })
    expect((await tool(key, 'submit_drafts', { trip: id, drafts: [{ field: 'spots', title: '景點', why: '查過官網，沒找到', options: [] }] })).bad).toBe(false); expect((await trip()).drafts).toHaveLength(1)
    // AI 的鑰匙不能走畫面，也不能拿號碼或登出別人
    for (const [k, u] of [['GET', `/api/trips/${id}`], ['GET', '/api/me/trips'], ['POST', '/api/me/code'], ['DELETE', '/api/me/devices'], ['POST', `/api/trips/${id}/mine`]] as const) expect([401, 404]).toContain((await call(k, u, k === 'POST' ? {} : undefined, auth(key))).status)
    expect((await rpc(me, 'tools/list')).status).toBe(401)
    await call('DELETE', '/api/me/ai-key', undefined, auth(me)); expect((await rpc(key, 'tools/list')).status).toBe(401)
  })
  it('家人的旅行也能放進來；被收回就不見，開團的人打開家人的連結不會降級', async () => {
    const { member, t } = await guest(), fam = (await keep(t)).data.me as string, boss = await person()
    expect(await ids(fam)).toEqual([id]); await keep(t, boss); expect((await call('GET', `/api/trips/${id}`, undefined, auth(boss))).data.me.role).toBe('planner')
    await act('member.uninvite', { member }); expect(await ids(fam)).toEqual([]); expect((await call('GET', `/api/trips/${id}`, undefined, auth(fam))).status).toBe(404)
    await call('DELETE', `/api/trips/${id}`, undefined, auth(boss)); expect(await ids(boss)).toEqual([])
  })
})
