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
  it('家人的鑰匙做不到規劃者的事', async () => {
    const t = crypto.randomUUID(), h = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).toString('hex')
    await m.sql('INSERT INTO access VALUES ($1, $2, $3, $4, $5, $6)', [h, id, 'm2', '家人', 'companion', ''])
    expect((await act('trip.setBasics', { days: 2 }, t)).status).toBe(403)
    expect((await act('hope.add', { text: '看海' }, t)).status).toBe(200)
    expect((await trip()).log.at(-1)).toMatchObject({ by: '家人', role: 'companion', via: 'screen' })
  })
  it('同時改不會蓋掉別人', async () => {
    const r = await Promise.all(['甲', '乙', '丙'].map((text) => act('hope.add', { text })))
    expect(r.map((x) => x.status)).toEqual([200, 200, 200])
    expect((await trip()).hopes.map((h: any) => h.text).sort()).toEqual(['丙', '乙', '甲'].sort())
    expect((await trip()).version).toBe(4)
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
  it('刪除整趟，紀錄和鑰匙一起刪，家人不能刪', async () => {
    const t = crypto.randomUUID(), h = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).toString('hex')
    await m.sql('INSERT INTO access VALUES ($1, $2, $3, $4, $5, $6)', [h, id, 'm2', '家人', 'companion', ''])
    expect((await call('DELETE', `/api/trips/${id}`, undefined, auth(t))).status).toBe(403)
    expect((await call('DELETE', `/api/trips/${id}`, undefined, auth())).status).toBe(200)
    for (const x of ['trips', 'trip_log', 'access']) expect(await m.sql(`SELECT 1 FROM ${x} WHERE ${x === 'trips' ? 'id' : 'trip_id'} = $1`, [id])).toEqual([])
  })
  it('資料庫不存鑰匙原文，紀錄不能改', async () => {
    expect(JSON.stringify(await m.sql('SELECT * FROM access'))).not.toContain(token)
    await expect(m.sql('UPDATE trip_log SET entry = $1', ['{}'])).rejects.toThrow('append-only')
  })
  it('重新啟動不會重複套用資料庫格式，也不動資料', async () => {
    await migrate(m.borrow, migrations())
    expect((await trip()).version).toBe(1)
  })
})
