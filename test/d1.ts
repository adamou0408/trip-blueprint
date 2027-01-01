import type { DatabaseSync } from 'node:sqlite'
import type { Db, Stmt } from '../server/index'

/** 測試用：把本機 SQLite 包成 D1 的樣子。 */
type S = Stmt & { run(): void }
export function d1(db: DatabaseSync): Db {
  const stmt = (sql: string, v: any[] = []): S => ({
    bind: (...x) => stmt(sql, x), first: async () => (db.prepare(sql).get(...v) ?? null) as any, all: async () => ({ results: db.prepare(sql).all(...v) as any[] }), run: () => { db.prepare(sql).run(...v) },
  })
  return { prepare: (s) => stmt(s), batch: async (list) => { db.exec('BEGIN'); try { for (const s of list as S[]) s.run(); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e } } }
}
