import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { migrate, postgres, type Borrow } from '../server/pg'

export const migrations = () => readdirSync('migrations').filter((n) => n.endsWith('.sql')).sort().map((name) => ({ name, sql: readFileSync(`migrations/${name}`, 'utf8') }))
/** 測試用：跑在記憶體裡的 Postgres。它只有一條連線，所以排隊借。 */
export async function memory() {
  const pg = new PGlite()
  let last: Promise<unknown> = Promise.resolve()
  const borrow: Borrow = (f) => { const r = last.then(() => f(pg as never)); last = r.catch(() => {}); return r }
  await migrate(borrow, migrations())
  return { db: postgres(borrow), borrow, close: () => pg.close(), sql: async (q: string, v: unknown[] = []) => (await borrow((c) => c.query(q, v))).rows as any[] }
}
