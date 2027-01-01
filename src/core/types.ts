import type { Best } from './best'

export type StationId = 'pick' | 'needs' | 'route' | 'book' | 'sights' | 'daily' | 'ready' | 'trip' | 'review'
export type Role = 'planner' | 'companion' | 'viewer'
export type Via = 'screen' | 'ai'
export type Age = 'adult' | 'elder' | 'kid'
export type Wish = 'food' | 'city' | 'culture' | 'nature' | 'sea' | 'snow' | 'park' | 'animal' | 'spa'
/** 食衣住行，加上門票和其他 */
export type CostKey = 'food' | 'wear' | 'stay' | 'move' | 'ticket' | 'other'
/** 黃燈的八大類和細項 */
export type CareCat = 'body' | 'family' | 'season' | 'crowd' | 'move' | 'money' | 'rule' | 'talk'
export type Care = 'altitude' | 'walk' | 'days' | 'long' | 'jetlag' | 'temp' | 'nap' | 'wheels' | 'doctor' | 'typhoon' | 'rain' | 'snowroad' | 'air' | 'holiday' | 'early' | 'closed'
  | 'local' | 'connect' | 'lasttrain' | 'licence' | 'mountain' | 'budget' | 'surge' | 'refund' | 'crime' | 'alert' | 'visa' | 'passport' | 'medicine' | 'language' | 'allergy' | 'veg'
/** must 一定要提醒；off 不用提醒；沒寫就是系統自己判斷 */
export type CareSet = Partial<Record<Care, 'must' | 'off'>>
/** 一個地方的一件事實。month 有寫的，換了月份就不算。 */
export interface Fact { tone: 'warn' | 'good'; text: string; month?: number | null; src?: Source }
export type CostStatus = 'estimate' | 'checked' | 'booked' | 'actual'
export type DayKind = 'move' | 'main' | 'easy' | 'rest'
export type StepStatus = 'todo' | 'done' | 'skipped' | 'recheck'
export type Range = [low: number, high: number]
export type Costs = Partial<Record<CostKey, number>>

/** 開車、找景點、跟著走 */
export type Duty = 'drive' | 'scout' | 'follow'
export interface Member { id: string; name: string; age: Age; needs: string[]; /** 先幫忙猜的需求，本人還沒說過 */ guessed?: string[]; duties?: Duty[] }
export interface Stop { id: string; place: string; name: string; nights: number; /** 緯度、經度；沒有就照名字找 */ at?: [number, number] }
export interface CostLine { range: Range; status: CostStatus; basis: string; source: string; checkedAt: string }
export interface Decision {
  id: string; station: StationId; choice: string; rejected: string; reason: string; source: string; at: string; by: string
}
export interface Spot { id: string; name: string; type: 'sight' | 'food'; kind: 'must' | 'maybe'; rain: boolean; note: string; /** 星期幾公休，0 是星期日；空的是天天開，沒寫是還沒查 */ closed?: number[]; /** 緯度、經度 */ at?: [number, number]; /** 從哪個願望來的 */ from?: string; /** 在哪一站，寫站名 */ near?: string | undefined }
/** 許願和參考來源：一句話、連結或截圖。level 由規劃者決定。 */
export interface Hope {
  id: string; kind: 'hint' | 'link' | 'shot'; text: string; url: string
  /** 圖片另外存，這裡只放編號 */
  shot: string
  level: 'must' | 'want' | 'ref'; by: string; at: string
  /** 人自己標記已經滿足 */
  done: boolean
  /** 從哪個連結、截圖或貼上的文字整理出來的，和原文那一小段 */
  from?: string; quote?: string; type?: 'sight' | 'food'
  /** 這個來源整理過了 */
  sorted?: true
  /** 示範借來的名字，不是真的從圖裡看到的 */ sim?: true
}
export interface Item {
  id: string; time: string; title: string; why: string; cost: Costs; prep: string[]; onDay: string[]; backup: string
  /** 已訂好、不能動；臨時改行程時要避開 */
  fixed: boolean
}
export interface Day { id: string; kind: DayKind; title: string; note: string; cost: Costs; items: Item[] }
/** 一段交通或住宿的一個選項。idea 還在比；picked 選了還沒訂；booked 訂好了。訂位代號不存。 */
export interface Offer {
  id: string; slot: string; state: 'idea' | 'picked' | 'booked'; title: string
  /** 全部人的台幣總額；null 是沒查到 */
  price: number | null; /** 路上幾分鐘 */ mins: number | null
  refund: 'free' | 'no' | ''; /** 免費取消到哪一天 */ until: string
  note: string; url: string; from: string; to: string; checkedAt: string; by: string
  /** 怎麼去：ride.ts 的其中一種 */ ride?: string
  /** AI 看過全部之後推薦的那一個 */ best?: true
  /** 一句話：推薦的寫為什麼選，其他寫為什麼沒選 */ why?: string
  /** 硬性不行的原因 */ no?: string
  /** 示範資料，不算查到 */ sim?: true
}
/** 省錢的五種做法 */
export type SavingWay = 'date' | 'stay' | 'pass' | 'meal' | 'ticket'
/** 採用過的省錢建議。ref 是它改到的東西，那個不在了就不算；start 是採用當時的出發日。 */
export interface Saved { way: SavingWay; name: string; save: Range | null; ref: string; start: string; at: string; by: string; /** 示範價格 */ sim?: true }
/** 一餐的一個選項。空字串和 null 都是沒查到；過敏只寫查到的，不猜。評論文字和星等不存。 */
export interface Eat {
  id: string; /** 哪一餐，行程裡那件事的 id */ item: string; state: 'idea' | 'picked'; title: string; kind: 'sit' | 'snack' | 'store' | 'hotel'
  /** 全部人的台幣總額 */
  price: Range | null; /** 從前一站走幾分鐘 */ walk: number | null
  hours: [string, string][] | null; closed: number[] | null; reserve: 'need' | 'no' | ''
  veg: 'yes' | 'no' | ''; kid: 'yes' | 'no' | ''; elder: 'yes' | 'no' | ''
  /** 不能吃的東西，這家避不避得開 */
  avoid: Record<string, 'yes' | 'no'>
  at?: [number, number]; note: string; url: string; checkedAt: string; by: string
  /** 示範資料，不算查到 */ sim?: true
  /** 選的時候改了行程哪裡，換掉時照這個收回 */
  did?: { title: string; base: string; /** 選好店就不用做的準備 */ cut: string[]; prep: string[]; onDay: string[]; backup: string; paid?: number; had?: number | null }
}
export interface Deadline { id: string; title: string; date: string; ifMissed: string }
/** 一則討論：可以針對某一天、某件事或某個景點，大家投票、接著說。 */
export interface Proposal {
  id: string; by: string; text: string; at: string; status: 'open' | 'accepted' | 'declined'
  on?: string; votes?: Record<string, boolean>; says?: { by: string; text: string; at: string }[]
}
/** 一個動作和它的內容。 */
export interface Call { name: string; input: unknown }
/** 哪裡查到的、哪天查的。 */
export interface Source { title: string; url: string; checkedAt: string }
/** 一個國家的入境規定；空字串是沒查到。 */
export interface EntryRule { visa: string; stay: string; passport: string; todo: string; checkedAt: string }
/** AI 填的草稿：人採用之前，行程不會變。options 是空的代表查過但查不到。 */
export interface Draft {
  id: string; field: string; title: string; why: string
  options: { label: string; note: string; calls: Call[]; sources: Source[] }[]
  by: string; at: string
  /** 填的時候看到的最後一筆紀錄；之後人改過同一處就要再看一次 */
  seen: string
  /** 模擬的 AI 填的 */
  sim?: true
}
export interface Change { path: (string | number)[]; before?: unknown; after?: unknown }
export interface LogEntry {
  id: string; at: string; by: string; /** 是哪一位；改名後還認得 */ who?: string; role: Role; via: Via; action: string; summary: string; changes: Change[]; undoes?: string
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
  /** 每個人的黃燈設定；沒設定的系統自己判斷 */
  watch: Record<string, CareSet>
  /** 各地查到的事實：地方 → 哪一件 */
  facts: Record<string, Record<string, Fact>>
  /** 最多能飛幾小時；null 是都可以，0 是不想飛 */
  maxHours: number | null
  start: string
  /** 日期還沒定，大概想幾月去 */
  month: number | null
  cap: number | null
  groups: string[]
  shortlist: string[]
  votes: Record<string, string>
  stops: Stop[]
  costs: Partial<Record<CostKey, CostLine>>
  /** 小孩算大人的幾成；沒寫就用預設 */
  kidShare: Partial<Record<CostKey, number>>
  ranges: { station: StationId; range: Range; at: string }[]
  steps: Record<StationId, Step>
  checks: Record<string, { by: string; at: string }>
  decisions: Decision[]
  spots: Spot[]
  hopes: Hope[]
  plan: Day[]
  deadlines: Deadline[]
  /** 交通和住宿的選項 */
  offers: Offer[]
  /** 每一餐的選項 */
  eats: Eat[]
  /** 全部看過後推薦的那一個：題目 → 推薦和其他選項 */
  best: Record<string, Best>
  /** 採用過的省錢建議 */
  saved: Saved[]
  proposals: Proposal[]
  /** AI 填好、等人決定的 */
  drafts: Draft[]
  /** 每一格的資料來源 */
  sources: Record<string, Source[]>
  /** 各國入境規定 */
  entry: Record<string, EntryRule>
  /** 拿哪一國的護照，入境規定跟著它走 */
  passport: string
  /** 定案：之後只有開團的人能直接改，其他人用提議 */
  settled: { by: string; at: string } | null
  /** 邀請過的旅伴，和他們的回覆 */
  invited: Record<string, string>
  replies: Record<string, Reply>
  /** 旅途中做完或跳過的事 */
  progress: Record<string, { by: string; at: string; skip: boolean }>
  log: LogEntry[]
}
