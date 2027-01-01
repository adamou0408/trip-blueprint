export type StationId = 'pick' | 'needs' | 'route' | 'book' | 'sights' | 'daily' | 'ready' | 'trip' | 'review'
export type Role = 'planner' | 'companion' | 'viewer'
export type Via = 'screen' | 'ai'
export type Age = 'adult' | 'elder' | 'kid'
export type Wish = 'food' | 'city' | 'culture' | 'nature' | 'sea' | 'snow' | 'park' | 'animal' | 'spa'
export type CostKey = 'move' | 'stay' | 'food' | 'ticket' | 'other'
export type CostStatus = 'estimate' | 'checked' | 'booked' | 'actual'
export type DayKind = 'move' | 'main' | 'easy' | 'rest'
export type StepStatus = 'todo' | 'done' | 'skipped' | 'recheck'
export type Range = [low: number, high: number]
export type Costs = Partial<Record<CostKey, number>>

/** 開車、找景點、跟著走 */
export type Duty = 'drive' | 'scout' | 'follow'
export interface Member { id: string; name: string; age: Age; needs: string[]; duties?: Duty[] }
export interface Stop { id: string; place: string; name: string; nights: number }
export interface CostLine { range: Range; status: CostStatus; basis: string; source: string; checkedAt: string }
export interface Decision {
  id: string; station: StationId; choice: string; rejected: string; reason: string; source: string; at: string; by: string
}
export interface Spot { id: string; name: string; type: 'sight' | 'food'; kind: 'must' | 'maybe'; rain: boolean; note: string; /** 從哪個願望來的 */ from?: string }
/** 許願和參考來源：一句話、連結或截圖。level 由規劃者決定。 */
export interface Hope {
  id: string; kind: 'hint' | 'link' | 'shot'; text: string; url: string
  /** 圖片另外存，這裡只放編號 */
  shot: string
  level: 'must' | 'want' | 'ref'; by: string; at: string
  /** 人自己標記已經滿足 */
  done: boolean
}
export interface Item {
  id: string; time: string; title: string; why: string; cost: Costs; prep: string[]; onDay: string[]; backup: string
  /** 已訂好、不能動；臨時改行程時要避開 */
  fixed: boolean
}
export interface Day { id: string; kind: DayKind; title: string; note: string; cost: Costs; items: Item[] }
export interface Deadline { id: string; title: string; date: string; ifMissed: string }
export interface Proposal { id: string; by: string; text: string; at: string; status: 'open' | 'accepted' | 'declined' }
export interface Change { path: (string | number)[]; before?: unknown; after?: unknown }
export interface LogEntry {
  id: string; at: string; by: string; role: Role; via: Via; action: string; summary: string; changes: Change[]; undoes?: string
}
/** 家人看過的回覆。行程之後又改了，stale 會變成 true。 */
export interface Reply { ok: boolean; at: string; stale: boolean }
export interface Step { status: StepStatus; by?: string; at?: string }

export interface Trip {
  id: string
  name: string
  /** 範例都是虛構的，畫面要標示 */
  example: boolean
  template: number
  version: number
  /** 從哪個分享複製來的，整串來源都記得 */
  from?: { id: string; name: string }[]
  members: Member[]
  days: number
  /** 最想要的，最多三個；空的代表都可以 */
  wishes: Wish[]
  start: string
  cap: number | null
  groups: string[]
  shortlist: string[]
  votes: Record<string, string>
  stops: Stop[]
  costs: Partial<Record<CostKey, CostLine>>
  ranges: { station: StationId; range: Range; at: string }[]
  steps: Record<StationId, Step>
  checks: Record<string, { by: string; at: string }>
  decisions: Decision[]
  spots: Spot[]
  hopes: Hope[]
  plan: Day[]
  deadlines: Deadline[]
  proposals: Proposal[]
  /** 邀請過的旅伴，和他們的回覆 */
  invited: Record<string, string>
  replies: Record<string, Reply>
  /** 旅途中做完或跳過的事 */
  progress: Record<string, { by: string; at: string; skip: boolean }>
  log: LogEntry[]
}
