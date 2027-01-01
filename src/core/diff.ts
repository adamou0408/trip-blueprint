import type { Change } from './types'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 找出兩份資料的差異。長度不同的清單整段記錄，才能正確復原。 */
export function diff(a: unknown, b: unknown, path: Change['path'] = []): Change[] {
  if (Object.is(a, b)) return []
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.flatMap((x, i) => diff(x, b[i], [...path, i]))
  if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => diff(a[k], b[k], [...path, k]))
  return [{ path, before: a, after: b }]
}
export function revert<T extends object>(target: T, changes: Change[]): T {
  const out = structuredClone(target)
  for (const c of [...changes].reverse()) {
    let at = out as any
    for (const k of c.path.slice(0, -1)) at = at[k]
    const last = c.path.at(-1)!
    if (c.before === undefined) delete at[last]
    else at[last] = structuredClone(c.before)
  }
  return out
}
