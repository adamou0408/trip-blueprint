import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it } from 'vitest'
import { handle, type Db, type Env, type Stmt } from '../server/index'

type S = Stmt & { run(): void }
function d1(db: DatabaseSync): Db {
  const stmt = (sql: string, v: any[] = []): S => ({
    bind: (...x) => stmt(sql, x), first: async () => (db.prepare(sql).get(...v) ?? null) as any, all: async () => ({ results: db.prepare(sql).all(...v) as any[] }), run: () => { db.prepare(sql).run(...v) },
  })
  return { prepare: (s) => stmt(s), batch: async (list) => { db.exec('BEGIN'); try { for (const s of list as S[]) s.run(); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e } } }
}
let sql: DatabaseSync, env: Env, id: string, token: string
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await handle(new Request(`https://x.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env)
  return { status: r.status, data: await r.json() as any }
}
const auth = (t = token) => ({ authorization: `Bearer ${t}` })
const act = (name: string, input: unknown = {}, t = token) => call('POST', `/api/trips/${id}/actions`, { name, input }, auth(t))
const trip = async () => (await call('GET', `/api/trips/${id}`, undefined, auth())).data.trip
beforeEach(async () => {
  sql = new DatabaseSync(':memory:'); sql.exec(readFileSync('migrations/0001_init.sql', 'utf8'))
  env = { DB: d1(sql), TEST_CODE: 'open' }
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
    const t = 'f'.repeat(40), h = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).toString('hex')
    sql.prepare('INSERT INTO access VALUES (?, ?, ?, ?, ?, ?)').run(h, id, 'm2', '家人', 'companion', '')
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
  it('資料庫不存鑰匙原文，紀錄不能改', () => {
    expect(JSON.stringify(sql.prepare('SELECT * FROM access').all())).not.toContain(token)
    expect(() => sql.prepare('UPDATE trip_log SET entry = ?').run('{}')).toThrow('append-only')
  })
})
