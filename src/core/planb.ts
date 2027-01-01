import { guess } from './kind'
import { isVague } from './review'
import { spotStop, stopOn } from './legs'
import { nowOf } from './road'
import type { Day, Item, Spot, Trip } from './types'
import { isWet, type DaySky } from './weather'

/**
 * 旅途中臨時要改：下雨了，或有人累了。
 * 只用行程裡已經有的東西（備案、下雨也能去的景點、別天的行程），不編新地方、不猜車程。
 * 已經訂好的和做完的都不動。這是照規則想的，之後真的 AI 提的也走同一個「臨時改這一天」。
 */
export type Why = 'rain' | 'tired'
export interface Edit {
  id: string
  /** 換成這個；原本的留作備案 */ title?: string
  time?: string
  /** 搬到哪一天 */ day?: string
  skip?: true
}
export interface Adapt { day: string; label: string; edits: Edit[]; add: { time: string; title: string }[] }
export interface Plan { id: string; icon: string; label: string; note: string; /** 改了會怎樣 */ lines: { time: string; was: string; now: string }[]; input: Adapt }

const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
const hm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
const spotOf = (t: Trip, title: string) => t.spots.filter((s) => title.includes(s.name)).sort((a, b) => b.name.length - a.name.length)[0]
const open = (s: Spot, date: string) => !s.closed?.includes(weekday(date))
/** 備案常常是一句話：「下雨就改去室內市集，走路就到。」只拿要做的那一段。 */
const then = (backup: string, when: RegExp) => { const s = backup.split(/[。；]/).find((x) => when.test(x)); return s?.match(/就(?:直接)?(?:改)?(?:成|去|玩)?([^，,]{2,40})/)?.[1]?.trim() ?? '' }

/** 下雨時這件事可以換成什麼。 */
function indoor(t: Trip, i: Item, here: number, date: string, used: Set<string>): { title: string; note: string } | null {
  const free = (s: Spot | undefined): s is Spot => !!s && s.rain && open(s, date) && !used.has(s.name) && !i.title.includes(s.name)
  // 在別站的、當天已經排的不提；看不出在哪一站的，只有人自己寫成備案才用
  const near = (s: Spot) => spotStop(t, s) === here, away = (s: Spot | undefined) => { const k = s ? spotStop(t, s) : null; return k !== null && k !== here }
  const named = spotOf(t, i.backup)
  if (away(named) || (named && used.has(named.name))) return pick()
  if (free(named)) return { title: named.name, note: '原本就排好的備案，下雨也能去' }
  const said = then(i.backup, /雨/)
  if (said && !(named && !open(named, date))) return { title: said, note: '原本就寫好的雨天備案' }
  const other = pick()
  if (other) return other
  // 備案只寫了一個名字：不知道下雨行不行，照實說
  return i.backup && !/[，。,]/.test(i.backup) && !used.has(i.backup) && !(named && !open(named, date)) ? { title: i.backup.slice(0, 60), note: '原本的備案，還沒查下雨能不能去' } : null
  function pick() { const o = t.spots.find((s) => free(s) && near(s) && !t.plan.some((d) => d.items.some((x) => x.title.includes(s.name)))); return o ? { title: o.name, note: '清單裡下雨也能去的，還沒排進行程' } : null }
}
const skipAll = (day: Day, label: string, list: Item[], add: Adapt['add'] = []): Pick<Plan, 'lines' | 'input'> => ({
  lines: [...add.map((a) => ({ time: a.time, was: '', now: a.title })), ...list.map((i) => ({ time: i.time, was: i.title, now: '不去了' }))],
  input: { day: day.id, label, edits: list.map((i) => ({ id: i.id, skip: true as const })), add },
})

/** 兩三個改法。沒有能改的就是空的，不硬湊。sky 是查到的預報，沒有就不拿天氣當理由。 */
export function plansFor(t: Trip, at: string, why: Why, sky: DaySky[] = []): Plan[] {
  const n = nowOf(t, at)
  if (n.phase !== 'during' || !n.today) return []
  const day = n.today, date = at.slice(0, 10), now = Math.ceil(mins(at.slice(11, 16)) / 5) * 5
  const left = day.items.filter((i) => !t.progress[i.id]), free = left.filter((i) => !i.fixed), out: Plan[] = []
  const here = stopOn(t, n.day - 1)
  const play = free.filter((i) => guess(i.title) === 'main' && (why === 'rain' || !isVague(i.title)))
  return (why === 'rain' ? rain() : tired()).slice(0, 3)

  function rain() {
    const wet = sky.find((d) => d.date === date)?.wet
    const hit = play.filter((i) => !spotOf(t, i.title)?.rain && (!wet || (i.time >= wet.from && i.time < wet.to) || mins(i.time) + 60 > mins(wet.from) && i.time < wet.to))
    const first = hit[0]
    if (!first) return out
    const used = new Set(day.items.map((i) => spotOf(t, i.title)?.name ?? i.title)), to = hit.flatMap((i) => { const x = indoor(t, i, here, date, used); if (!x) return []; used.add(x.title); return [{ i, ...x }] })
    if (to.length) out.push({ id: 'indoor', icon: 'umbrella', label: `改成${to.map((x) => x.title).join('、')}`.slice(0, 40), note: to[0]!.note, lines: to.map((x) => ({ time: x.i.time, was: x.i.title, now: x.title })), input: { day: day.id, label: '下雨，換成備案', edits: to.map((x) => ({ id: x.i.id, title: x.title })), add: [] } })
    // 跟後面的室內行程對調：要住同一站、兩邊都沒訂死、那天沒說會下雨
        for (let k = n.day; k < t.plan.length; k++) {
      const that = t.plan[k]!, when = sky.find((d) => d.date === addDate(date, k + 1 - n.day))
      const s2 = stopOn(t, k)
      if (s2 !== here || isWet(when) || that.kind === 'move') continue
      const x = that.items.find((i) => !i.fixed && !t.progress[i.id] && spotOf(t, i.title)?.rain && open(spotOf(t, i.title)!, date) && !used.has(spotOf(t, i.title)!.name)), mine = spotOf(t, first.title)
      if (!x || (mine && !open(mine, addDate(date, k + 1 - n.day)))) continue
      out.push({ id: 'trade', icon: 'swap', label: `和第 ${k + 1} 天對調`, note: when ? '那天預報不會下雨' : '那天的天氣還查不到', lines: [{ time: first.time, was: first.title, now: x.title }, { time: `第 ${k + 1} 天`, was: x.title, now: first.title }], input: { day: day.id, label: `下雨，和第 ${k + 1} 天對調`, edits: [{ id: first.id, day: that.id, time: x.time }, { id: x.id, day: day.id, time: first.time }], add: [] } })
      break
    }
    // 雨停再去：後面要有空，而且不會太晚
    if (wet && wet.to <= '17:00' && wet.to > first.time && !left.some((i) => i !== first && mins(i.time) > mins(wet.to) - 60 && mins(i.time) < mins(wet.to) + 90)) out.push({ id: 'later', icon: 'clock', label: `等雨停，${wet.to} 再去`, note: '照預報的時間，雨可能提早或晚停', lines: [{ time: wet.to, was: `${first.time} ${first.title}`, now: first.title }], input: { day: day.id, label: '等雨停再去', edits: [{ id: first.id, time: wet.to }], add: [] } })
    // 本來就沒決定去哪裡，沒有「不去了」這回事
    if (isVague(first.title)) out.push({ id: 'skip', icon: 'rest', label: '先在住處休息', note: '今天還沒排景點，沒有要取消的', lines: [{ time: first.time, was: first.title, now: '在住處休息' }], input: { day: day.id, label: '下雨，先休息', edits: [{ id: first.id, title: '在住處休息' }], add: [] } })
    else out.push({ id: 'skip', icon: 'rest', label: '這個不去了，慢慢來', note: '空出來的時間休息', ...skipAll(day, '下雨，少去一個', [first]) })
    return out
  }

  function tired() {
    // 自己寫過「太累就…」的最準
    const own = free.slice(0, 3).flatMap((i) => { const x = then(i.backup, /累|走不動/); return x ? [{ i, x }] : [] })[0]
      ?? free.slice(0, 1).flatMap((i) => (guess(i.title) === 'move' && /計程車|叫車/.test(i.backup) ? [{ i, x: then(i.backup, /車/) || i.backup }] : []))[0]
    if (own) out.push({ id: 'own', icon: guess(own.x) === 'food' ? 'food' : guess(own.i.title), label: own.x.slice(0, 40), note: '原本就寫好的備案', lines: [{ time: own.i.time, was: own.i.title, now: own.x }], input: { day: day.id, label: '累了，換成備案', edits: [{ id: own.i.id, title: own.x.slice(0, 60) }], add: [] } })
    // 先休息一小時，後面順延到下一件訂好的事之前
    const next = left[0], fixed = left.findIndex((i) => i.fixed), move = fixed < 0 ? left : left.slice(0, fixed), shift = next ? Math.max(0, now + 60 - mins(next.time)) : 0
    const last = move.at(-1), stop = fixed < 0 ? 22 * 60 : mins(left[fixed]!.time) - 30
    if (next && !next.fixed && guess(next.title) !== 'rest' && guess(next.title) !== 'chat' && now + 60 < 22 * 60 && last && mins(last.time) + shift <= Math.max(stop, shift ? 0 : mins(last.time))) out.push({
      id: 'rest', icon: 'rest', label: '先休息一小時', note: shift ? `後面 ${move.length} 件事晚 ${shift} 分鐘${fixed < 0 ? '' : '，訂好的不動'}` : '離下一件事還有空，後面都不用改',
      lines: [{ time: hm(now), was: '', now: '休息' }, ...(shift ? [{ time: hm(mins(next.time) + shift), was: `${next.time} ${next.title}`, now: next.title }] : [])],
      input: { day: day.id, label: '先休息一小時', edits: shift ? move.map((i) => ({ id: i.id, time: hm(mins(i.time) + shift) })) : [], add: [{ time: hm(now), title: '休息' }] },
    })
    if (play[0]) out.push({ id: 'skip', icon: 'easy', label: `少去一個：${play[0].title}`.slice(0, 40), note: play.length > 1 ? `後面還有 ${play.length - 1} 個` : '其他照舊', ...skipAll(day, '累了，少去一個', [play[0]]) })
    if (play.length > 1) out.push({ id: 'home', icon: 'stay', label: '今天到這裡，回去休息', note: '吃飯和訂好的都留著', ...skipAll(day, '今天到這裡', play, [{ time: hm(Math.min(now, 23 * 60)), title: '回住處休息' }]) })
    return out
  }
}
const addDate = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
