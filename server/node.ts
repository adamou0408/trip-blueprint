// 正式執行的入口：一個小型 Node 伺服器，送畫面也接 API。
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import pg from 'pg'
import { claude } from './brain'
import { handle, MAX_BODY, type Env } from './index'
import { migrate, postgres, type Borrow } from './pg'

const TYPE: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' }
// 主機和別的專案共用，所以最多只用三條連線，慢的查詢十秒就停
function shared(url: string): Borrow {
  const pool = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, statement_timeout: 10_000 })
  pool.on('error', (e) => console.error('db', e.name))
  end = () => pool.end()
  return async (f) => { const c = await pool.connect(); try { return await f(c) } finally { c.release() } }
}
/** 試用：資料存在這台電腦的資料夾，不用另外裝資料庫。只有一條連線，所以排隊用。 */
async function local(dir: string): Promise<Borrow> {
  const { PGlite } = await import('@electric-sql/pglite')
  mkdirSync(dir, { recursive: true })
  const db = new PGlite(join(dir, 'db'))
  end = () => db.close()
  let last: Promise<unknown> = Promise.resolve()
  return (f) => { const r = last.then(() => f(db as never)); last = r.catch(() => {}); return r }
}
let end: () => Promise<void> = async () => {}
const { DATABASE_URL, DATA_DIR } = process.env
if (!DATABASE_URL && !DATA_DIR) throw new Error('要設定 DATABASE_URL，或用 npm run try 在這台電腦試用')
const borrow = DATABASE_URL ? shared(DATABASE_URL) : await local(DATA_DIR!)
await migrate(borrow, readdirSync('migrations').filter((n) => n.endsWith('.sql')).sort().map((name) => ({ name, sql: readFileSync(join('migrations', name), 'utf8') })))

// 啟動時就把畫面檔讀進來：只送得出這些檔案
const files = new Map(readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { const p = join(f.parentPath, f.name); return [p.slice('dist'.length).replaceAll('\\', '/'), readFileSync(p)] }))
// 不用 ANTHROPIC_API_KEY 這個名字：同一台電腦上的 Claude Code 也會讀到，會把它的花費一起算進來
const KEY = process.env.TRIP_CLAUDE_KEY?.trim()
const env: Env = { DB: postgres(borrow), TEST_CODE: process.env.TEST_CODE, ...(KEY ? { AI: claude(KEY) } : {}) }

const server = createServer(async (q, s) => {
  try {
    const { pathname: raw, search } = new URL(q.url ?? '/', 'http://x')
    if (!raw.startsWith('/api/')) {
      const path = raw === '/' ? '/index.html' : raw, f = files.get(path)
      s.writeHead(f ? 200 : 404, { 'content-type': (f && TYPE[extname(path)]) || 'text/plain', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' })
      s.end(q.method === 'HEAD' ? undefined : f ?? 'not found')
      return
    }
    const parts: Buffer[] = []
    let size = 0
    for await (const b of q) { size += b.length; if (size > MAX_BODY * 4) { s.writeHead(413, { connection: 'close' }); s.end(); return } parts.push(b) }
    const r = await handle(new Request(`http://x${raw}${search}`, { method: q.method, headers: q.headers as Record<string, string>, body: parts.length ? Buffer.concat(parts) : undefined }), env)
    s.writeHead(r.status, Object.fromEntries(r.headers))
    // AI 連線的回應可能一段一段來，收到就送；對方離開就停
    const out = r.body?.getReader()
    s.on('close', () => void out?.cancel().catch(() => {}))
    for (let x = await out?.read(); x && !x.done; x = await out!.read()) s.write(x.value)
    s.end()
  } catch (e) { console.error('unexpected', e instanceof Error ? e.name : 'error'); if (!s.headersSent) s.writeHead(500); s.end() }
}).listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '0.0.0.0', () => console.log(`ready: http://localhost:${process.env.PORT ?? 3000}，AI：${KEY ? '真的 Claude' : '模擬'}`))
process.on('SIGTERM', () => server.close(() => void end().then(() => process.exit(0))))
