import type { Range, Source } from './types'

/**
 * 「全部看過，只推薦一個」共用的格式：當地移動、餐廳、住宿、景點都用這一份。
 * 人只看到推薦的那一個和一句理由；其他選項和沒選的原因，點開才看得到。
 */
/** 一件看得到依據的事。checked 查到的，一定有來源；rule 照這趟的人和路線算的；estimate 估的；none 沒查到 */
export interface Mark { text: string; known: 'checked' | 'rule' | 'estimate' | 'none'; tone?: 'good' | 'bad' | undefined; src?: Source | undefined }
export interface Option {
  id: string; name: string
  /** 一句話：推薦的寫為什麼選它，其他的寫為什麼沒選 */
  why: string
  /** 硬性不行（沒有駕照、會過敏、那裡沒有地鐵）；空的代表只是比較差 */
  no: string
  /** 全部的人、台幣；沒有資料是 null，不猜 */
  price: Range | null
  /** 這個金額是多久的，例如一天；沒寫就是全部 */
  per?: string | undefined
  /** 選這個大概省多少；沒有資料就不寫 */
  save?: Range | null | undefined
  /** 大概幾分鐘；沒有資料是 null */
  mins: Range | null
  /** 金額和時間是查到的還是估的 */
  known: Mark['known']
  marks: Mark[]
}
export interface Board {
  topic: string
  /** 推薦哪一個；空的代表沒有一個適合，不硬推 */
  pick: string
  options: Option[]
  /** 沒查到、可能會改變推薦的；有寫的話，畫面會說「先推薦這個，還沒查到…」 */
  unknown: string[]
  /** 照規則和估計排的，還沒有人去查 */
  sim?: true | undefined
}
/** 採用後存進行程的。mark 是當時的人和路線，變了就要重看。 */
export interface Best extends Board { mark: string; by: string; at: string; /** 人自己換過 */ mine?: true }

/** 判斷規則給的分數和理由；分數只在裡面用，不給人看。 */
export interface Scored extends Omit<Option, 'why'> { score: number; plus: string[]; minus: string[] }
/** 硬性不行的先拿掉，再挑分數最高的；每一個沒選的都說得出原因。 */
export function recommend(topic: string, list: Scored[], o: { unknown?: string[]; sim?: true } = {}): Board {
  const order = [...list].sort((a, b) => +!!a.no - +!!b.no || b.score - a.score), top = order[0] && !order[0].no ? order[0] : null
  return {
    topic, pick: top?.id ?? '', unknown: o.unknown ?? [], ...(o.sim ? { sim: true as const } : {}),
    options: order.map(({ score: _s, plus, minus, ...x }) => ({ ...x, why: x.no || (x.id === top?.id ? plus.slice(0, 2).join('，') || '條件最合' : minus[0] ?? `也可以，${top!.name}更合適`) })),
  }
}
export const pickOf = (b: Board) => b.options.find((x) => x.id === b.pick) ?? null
/** 一整塊不合規定的原因；沒問題就是 null。 */
export function boardError(b: Board, all: readonly (readonly [id: string, name: string])[] = []): string | null {
  const ids = b.options.map((o) => o.id), top = pickOf(b), left = all.filter(([id]) => !ids.includes(id))
  if (new Set(ids).size !== ids.length) return '同一個選項出現兩次'
  if (left.length) return `還沒看過：${left.map(([, name]) => name).join('、')}`
  if (b.pick && !top) return '推薦的那個不在選項裡'
  if (top?.no) return `推薦的「${top.name}」寫了不行：${top.no}`
  if (!b.pick && b.options.some((o) => !o.no)) return '還有可以選的，要推薦一個'
  if (b.options.some((o) => o.marks.some((m) => m.known === 'checked' && !m.src))) return '寫查到的，要附來源'
  return b.options.some((o) => o.known === 'checked' && (o.price || o.mins) && !o.marks.some((m) => m.src)) ? '金額或時間寫查到的，要附來源' : null
}
