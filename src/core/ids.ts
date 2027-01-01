/** 同一個 seed 依序產生同樣的編號，手機和伺服器才對得起來。 */
export function ids(seed: string) { let n = 0; return () => `${seed}-${n++}` }
/** 區網的 http 網址沒有 randomUUID，所以自己組。 */
export const newSeed = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')
/** AI 一次最多交幾格：兩週的每一餐加上其他格子，一次交得完 */
export const MAX_DRAFTS = 60
