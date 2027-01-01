import { useState } from 'preact/hooks'
import { dinersOf, EAT_KIND, fillEat, mealAsk, mealBoard, mealField, mealsOf, mealTrouble, pickedOf, stopAt, wantedIn, type EatAdd, type EatIn, type Meal } from '../core/eat'
import { fillDrafts } from '../core/helper'
import type { Draft, Trip } from '../core/types'
import { Icon } from './art'
import { BestOne } from './best'
import { act, askAi } from './store'
import { AddLine, mapsLink } from './ui'
import './eat.css'

/** 一餐的選項：AI 剛交的和以前留下來的一起比。pick 做的事不一樣，看起來一樣。 */
interface Choice { eat: EatIn; choose: (sure: boolean) => boolean }
const accept = (d: Draft, n: number, sure: boolean) => act('draft.accept', { picks: [{ id: d.id, options: [n] }], sure })
const draftOf = (t: Trip, m: Meal) => t.drafts.find((d) => d.field === mealField(m.item.id))
function choices(t: Trip, m: Meal): Choice[] {
  const d = draftOf(t, m), fresh = (d?.options ?? []).flatMap((o, n): Choice[] => { const i = o.calls.find((c) => c.name === 'eat.add')?.input as EatAdd | undefined, s = o.sources[0]; return i ? [{ eat: fillEat(t, { ...i, url: i.url || (s?.url ?? '') }, s?.checkedAt), choose: (sure) => accept(d!, n, sure) }] : [] })
  const have = new Set(fresh.map((x) => x.eat.title))
  return [...fresh, ...t.eats.filter((e) => e.item === m.item.id && !have.has(e.title)).map((e): Choice => ({ eat: wantedIn(t, e), choose: (sure) => act('eat.pick', { id: e.id, sure }) }))]
}
/** 一次照推薦吃：只收不用再問的；要先問過敏的，留給人一餐一餐看。 */
const ready = (t: Trip) => mealsOf(t).flatMap((m) => {
  const d = draftOf(t, m), list = d ? choices(t, m).slice(0, d.options.length) : [], b = mealBoard(t, m, list.map((x) => x.eat))
  return d && b.pick && !b.ask.length && !pickedOf(t, m.item.id) ? [{ id: d.id, options: [+b.pick] }] : []
})
/** 每天行程最上面一行：還沒挑就請 AI 挑，挑好了就一次採用。沒事就不出現。 */
export function Meals({ trip, go }: { trip: Trip; go: (n: number) => void }) {
  const all = mealsOf(trip), bad = all.filter((m) => { const o = pickedOf(trip, m.item.id); return o && mealTrouble(trip, m, o).length })
  const can = fillDrafts(trip).some((d) => d.field.startsWith('meal:')), picks = ready(trip), d = dinersOf(trip)
  const ask = all.filter((m) => draftOf(trip, m)?.options.length && !pickedOf(trip, m.item.id)).length - picks.length
  if (!bad.length && !can && !picks.length && ask <= 0) return null
  return <section class="card meals" aria-label="每一餐">
    <h2 class="row"><span><Icon n="food" />每一餐</span><small>選好 {all.filter((m) => pickedOf(trip, m.item.id)).length}/{all.length}</small></h2>
    {bad.map((m) => <button key={m.item.id} class="warn" onClick={() => go(m.n)}><Icon n="alert" size={18} />第 {m.n + 1} 天{m.name}要換：{pickedOf(trip, m.item.id)!.title}{mealTrouble(trip, m, pickedOf(trip, m.item.id)!)[0]}<Icon n="next" size={18} /></button>)}
    {picks.length > 0 ? <button class="primary wide" onClick={() => act('draft.accept', { picks })}><Icon n="check" />{picks.length} 餐都照推薦</button>
      : can && <button class="primary wide" onClick={() => askAi(trip)}><Icon n="food" />AI 幫每一餐挑一家</button>}
    {ask > 0 && <p class="hint">{picks.length > 0 && '另外 '}{ask} 餐{d.avoid.length || d.vague ? `的過敏${d.vague ? '要先寫清楚對什麼過敏' : '還沒查到'}` : d.veg ? '的素食還沒查到' : '還沒有合適的'}，到那一天一餐一餐看</p>}
    {picks.length > 0 && <p class="hint">想換的，到那一天點開那一餐</p>}
  </section>
}
/** 還沒選之前，在那一餐旁邊就看得到推薦哪一家。 */
export function MealHint({ trip, item }: { trip: Trip; item: string }) {
  const m = mealsOf(trip).find((x) => x.item.id === item)
  if (!m || pickedOf(trip, item)) return null
  const list = choices(trip, m), b = mealBoard(trip, m, list.map((x) => x.eat))
  return b.pick ? <small class="mealhint">推薦{list[+b.pick]!.eat.title}</small> : null
}
/** 那一餐底下的推薦；選好了就縮成一行。 */
export function MealPick({ trip, item, edit }: { trip: Trip; item: string; edit: boolean }) {
  const m = mealsOf(trip).find((x) => x.item.id === item), [more, setMore] = useState(false)
  if (!m) return null
  const got = pickedOf(trip, item), d = draftOf(trip, m), list = choices(trip, m), where = stopAt(trip, m.n)?.name ?? ''
  const look = (name: string, mine: boolean) => <a class="text" href={mapsLink(mine ? `${name} ${where}` : `${where} ${m.name} 餐廳`)} target="_blank" rel="noreferrer"><Icon n="map" size={18} />{mine ? '到 Google 地圖看評價' : '到 Google 地圖找附近的'}</a>
  if (got && !more) { const bad = mealTrouble(trip, m, got), ask = mealAsk(trip, m, got); return <div class="mealpick">
    {bad.length > 0 && <p class="warn"><Icon n="alert" size={18} />{got.title}{bad.join('、')}，要換一家</p>}
    {ask.length > 0 && <p class="warn"><Icon n="alert" size={18} />先問{ask.join('、')}</p>}
    {got.note && <p class="hint">{got.note}{got.sim && '（示範的店）'}</p>}
    <div class="tools">{look(got.title, !got.sim)}{edit && <button onClick={() => setMore(true)}><Icon n="swap" />換一家</button>}</div></div> }
  const rows = list.filter((x) => !got || x.eat.title !== got.title), b = mealBoard(trip, m, rows.map((x) => x.eat)), done = (x: boolean) => { if (x) setMore(false) }
  const best = rows[+b.pick || 0]?.eat, can = edit && !list.length && fillDrafts(trip).some((x) => x.field === mealField(item))
  return <div class="mealpick">
    {rows.some((x) => x.eat.sim) && <p class="demo">示範的店和價格，不是真的查到的</p>}
    {rows.length > 0 && <BestOne title={`第 ${m.n + 1} 天${m.name}`} board={b} icon={(id) => EAT_KIND[rows[+id]?.eat.kind ?? 'sit'].icon} accept={edit ? () => done(rows[+b.pick]!.choose(false)) : undefined} choose={edit ? (o) => done(rows[+o.id]!.choose(!!o.no)) : undefined} />}
    {b.ask.length > 0 && <p class="warn"><Icon n="alert" size={18} />{b.ask.join('、')}要先問店家。選了會放進出門前的準備</p>}
    {!rows.length && d && !d.options.length && <p class="hint">AI 查過，查不到：{d.why}</p>}
    {can && <button class="primary wide" onClick={() => askAi(trip)}><Icon n="food" />AI 幫每一餐挑一家</button>}
    <div class="tools">{look(best?.title ?? '', !!best && !best.sim && !!b.pick)}</div>
    {edit && <AddLine label="我自己選的店" draft={`eat-${item}`} placeholder="店名" onAdd={(title) => { const ok = act('eat.add', { item, title: title.slice(0, 40), pick: true }); done(ok); return ok }} />}
    {more && <button class="text" onClick={() => setMore(false)}>不換了</button>}
  </div>
}
