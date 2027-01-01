// 在一般電腦上試用：網頁、伺服器、資料庫一起啟動，資料存在 .data/。只放虛構資料。
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
process.env.DATA_DIR ??= '.data'
mkdirSync(process.env.DATA_DIR, { recursive: true })
const file = `${process.env.DATA_DIR}/code.txt`
if (!process.env.TEST_CODE && !existsSync(file)) writeFileSync(file, randomBytes(6).toString('hex'), { mode: 0o600 })
process.env.TEST_CODE ??= readFileSync(file, 'utf8').trim()
// 預設只有這台電腦打得開；要讓同一個網路的手機試用，設 HOST=0.0.0.0
process.env.HOST ??= '127.0.0.1'
console.log(`測試通行碼：${process.env.TEST_CODE}（存在 ${file}）`)
await import('../build/node.js')
