/** 同一個 seed 依序產生同樣的編號，手機和伺服器才對得起來。 */
export function ids(seed: string) { let n = 0; return () => `${seed}-${n++}` }
export const newSeed = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16)
