import type { Db, Stmt } from './index'

/** pg 的連線和測試用的 PGlite 都有這個方法。 */
export interface Conn { query(sql: string, v?: unknown[]): Promise<{ rows: unknown[] }> }
/** 借一條連線用完就還，交易期間都在同一條上。 */
export type Borrow = <T>(f: (c: Conn) => Promise<T>) => Promise<T>
type S = Stmt & { run(c: Conn): Promise<{ rows: unknown[] }> }

async function tx<T>(c: Conn, f: () => Promise<T>): Promise<T> {
  await c.query('BEGIN')
  try { const r = await f(); await c.query('COMMIT'); return r } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e }
}
export function postgres(borrow: Borrow): Db {
  const stmt = (sql: string, v: unknown[] = []): S => {
    const run = (c: Conn) => c.query(sql, v)
    return { run, bind: (...x) => stmt(sql, x), first: async () => ((await borrow(run)).rows[0] ?? null) as never, all: async () => ({ results: (await borrow(run)).rows as never }) }
  }
  return {
    prepare: (sql) => { let n = 0; return stmt(sql.replace(/\?/g, () => `$${++n}`)) },
    batch: (list) => borrow((c) => tx(c, async () => { for (const s of list as S[]) await s.run(c) })),
  }
}
/** 還沒套用過的資料庫格式，照檔名順序各套用一次。同時啟動兩台也只會做一次。檔案裡每一句以行尾的分號結束。 */
export const migrate = (borrow: Borrow, files: { name: string; sql: string }[]) => borrow((c) => tx(c, async () => {
  await c.query('SELECT pg_advisory_xact_lock(20270101)')
  await c.query('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now())')
  const done = new Set((await c.query('SELECT name FROM migrations')).rows.map((r) => (r as { name: string }).name))
  for (const f of files) {
    if (done.has(f.name)) continue
    for (const q of f.sql.split(/;\s*$/m)) if (q.replace(/^--.*$/gm, '').trim()) await c.query(q)
    await c.query('INSERT INTO migrations (name) VALUES ($1)', [f.name])
  }
}))
