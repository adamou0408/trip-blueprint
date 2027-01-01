import { countAges } from './estimate'
import { AGE_WORD, WISH_WORD } from './words'
import type { Age, Trip, Wish } from './types'

/** 從走過的旅行學到的習慣。先問過才存，看得到、關得掉、刪得掉，只留在自己這邊。 */
export type Habit = { on: boolean } & (
  | { id: 'party'; members: { name: string; age: Age; needs: string[] }[] }
  | { id: 'wish'; wishes: Wish[] }
)
export function habitText(h: Habit): string {
  if (h.id === 'wish') return `喜歡${h.wishes.map((w) => WISH_WORD[w]).join('、')}`
  const n = { adult: 0, elder: 0, kid: 0 }
  for (const m of h.members) n[m.age]++
  const needs = [...new Set(h.members.flatMap((m) => m.needs))]
  return `常一起去：${(Object.keys(n) as Age[]).filter((k) => n[k]).map((k) => `${n[k]} 位${AGE_WORD[k]}`).join('、')}${needs.length ? `（${needs.join('、')}）` : ''}`
}
const same = (a: Habit, b: Habit) => JSON.stringify({ ...a, on: true }) === JSON.stringify({ ...b, on: true })
/** 這趟有什麼值得記住；已經記過一樣的就不再問。 */
export function suggest(t: Trip, have: Habit[]): Habit[] {
  const all: Habit[] = [{ id: 'party', on: true, members: t.members.map(({ name, age, needs }) => ({ name, age, needs })) }, ...(t.wishes.length ? [{ id: 'wish' as const, on: true, wishes: t.wishes }] : [])]
  return all.filter((h) => !have.some((x) => same(x, h)))
}
/** 開新旅行時帶入，用的是和畫面相同的功能，所以看得到也能復原。 */
export function applyHabits(habits: Habit[], run: (name: string, input: unknown) => Trip) {
  for (const h of habits) {
    if (!h.on) continue
    if (h.id === 'wish') { run('trip.setBasics', { wishes: h.wishes }); continue }
    const t = run('trip.setBasics', countAges(h.members.map((m, i) => ({ ...m, id: String(i) }))))
    for (const age of ['adult', 'elder', 'kid'] as const) {
      const now = t.members.filter((m) => m.age === age)
      h.members.filter((m) => m.age === age).forEach((m, i) => run('member.update', { member: now[i]!.id, name: m.name, needs: m.needs }))
    }
  }
}
