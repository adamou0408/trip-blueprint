// 正式執行的入口：一個小型 Node 伺服器，送畫面也接 API。
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import pg from 'pg'
import { handle, MAX_BODY, type Env } from './index'
import { migrate, postgres, type Borrow } from './pg'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL 沒有設定')
const TYPE: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' }
// 主機和別的專案共用，所以最多只用三條連線，慢的查詢十秒就停
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, statement_timeout: 10_000 })
pool.on('error', (e) => console.error('db', e.name))
const borrow: Borrow = async (f) => { const c = await pool.connect(); try { return await f(c) } finally { c.release() } }
await migrate(borrow, readdirSync('migrations').filter((n) => n.endsWith('.sql')).sort().map((name) => ({ name, sql: readFileSync(join('migrations', name), 'utf8') })))

// 啟動時就把畫面檔讀進來：只送得出這些檔案
const files = new Map(readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { const p = join(f.parentPath, f.name); return [p.slice('dist'.length), readFileSync(p)] }))
const env: Env = { DB: postgres(borrow), TEST_CODE: process.env.TEST_CODE }

const server = createServer(async (q, s) => {
  try {
    const raw = new URL(q.url ?? '/', 'http://x').pathname
    if (!raw.startsWith('/api/')) {
      const path = raw === '/' ? '/index.html' : raw, f = files.get(path)
      s.writeHead(f ? 200 : 404, { 'content-type': (f && TYPE[extname(path)]) || 'text/plain', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' })
      s.end(q.method === 'HEAD' ? undefined : f ?? 'not found')
      return
    }
    const parts: Buffer[] = []
    let size = 0
    for await (const b of q) { size += b.length; if (size > MAX_BODY * 4) { s.writeHead(413, { connection: 'close' }); s.end(); return } parts.push(b) }
    const r = await handle(new Request(`http://x${raw}`, { method: q.method, headers: q.headers as Record<string, string>, body: parts.length ? Buffer.concat(parts) : undefined }), env)
    s.writeHead(r.status, Object.fromEntries(r.headers))
    s.end(await r.text())
  } catch (e) { console.error('unexpected', e instanceof Error ? e.name : 'error'); if (!s.headersSent) s.writeHead(500); s.end() }
}).listen(Number(process.env.PORT ?? 3000), '0.0.0.0', () => console.log('ready'))
process.on('SIGTERM', () => server.close(() => void pool.end().then(() => process.exit(0))))
