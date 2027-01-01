import { newSeed } from '../core/ids'
/** 截圖另外存在這支手機的 IndexedDB；縮小後重新編碼，順便去掉拍攝地點。 */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('trip-blueprint', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('shots')
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
})
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((ok, no) => { const t = db.transaction('shots', mode); const r = f(t.objectStore('shots')); t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error) })
  } finally { db.close() }
}
export async function saveShot(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close()
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.82))
  const id = newSeed()
  await tx('readwrite', (s) => s.put(blob, id))
  return id
}
export const loadShot = (id: string) => tx<Blob | undefined>('readonly', (s) => s.get(id))
export async function dropShots(ids: string[]) { try { for (const id of ids) await tx('readwrite', (s) => s.delete(id)) } catch { /* 沒有儲存空間可清 */ } }
export async function sweepShots(used: string[]) {
  try { await dropShots((await tx('readonly', (s) => s.getAllKeys())).map(String).filter((k) => !used.includes(k))) } catch { /* 瀏覽器不給存 */ }
}
