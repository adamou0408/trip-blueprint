import { useState } from 'preact/hooks'

/** 打到一半還沒送出的字：離開、重開都還在。圖片和密碼不存。 */
const KEY = 'trip-blueprint:drafts'
const box: Record<string, string> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} } })()
const put = (k: string, v: string) => { if (v) box[k] = v; else delete box[k]; const all = Object.keys(box); for (const old of all.slice(0, Math.max(0, all.length - 100))) delete box[old]; try { localStorage.setItem(KEY, JSON.stringify(box)) } catch { /* 存不下就只留在畫面上 */ } }
/** 第三個值：這是上次留下來的，畫面要說一聲。 */
export function useDraft(key: string): [string, (v: string) => void, boolean] {
  const [v, set] = useState(box[key] ?? ''), [old, setOld] = useState(!!box[key])
  return [v, (x) => { put(key, x); set(x); setOld(false) }, old]
}
export const dropDrafts = (trip: string) => { for (const k of Object.keys(box)) if (k.startsWith(`${trip}/`)) put(k, '') }
// 手機切走或關掉時，正在改的欄位先存起來
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') (document.activeElement as HTMLElement | null)?.blur?.() })
