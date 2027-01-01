import { useState } from 'preact/hooks'
import { climateOf } from '../core/cares'
import type { Plan, Why } from '../core/planb'
import type { Trip } from '../core/types'
import { farOff } from '../core/wide'
import { isWet, WEATHER_BY, type Sky } from '../core/weather'
import { Icon } from './art'
import type { SkyNow } from './sky'
import './best.css'
import { act, query, toast } from './store'

const SKY: Record<Sky, [string, string]> = { sun: ['sun', '晴'], cloud: ['cloud', '多雲'], rain: ['umbrella', '會下雨'], snow: ['flake', '會下雪'], storm: ['bolt', '會打雷下雨'] }
const hour = (at: string) => new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** 查到就寫幾點查的；還沒有預報就用往年平均，查不到就說查不到。 */
export function WeatherChip({ sky }: { sky: SkyNow }) {
  const d = sky.today
  if (d) return <span class="skybox"><span class={`sky ${isWet(d) ? 'mid' : ''}`}><Icon n={SKY[d.sky][0]} size={20} />{SKY[d.sky][1]} <b>{d.low === d.high ? d.low : `${d.low}–${d.high}`}°</b></span><small>{d.wet && `大約 ${d.wet.from} 到 ${d.wet.to}，`}{sky.ask?.name}，{hour(sky.asked)} 查</small><small><a href={WEATHER_BY.url} target="_blank" rel="noreferrer">{WEATHER_BY.name}</a> <a href={WEATHER_BY.licenceUrl} target="_blank" rel="noreferrer">{WEATHER_BY.licence}</a>，整理過</small></span>
  if (sky.state === 'wait') return <span class="sky none">查天氣…</span>
  if (sky.state === 'off') return <span class="sky none"><Icon n="cloud" size={20} />現在查不到天氣</span>
  if (sky.state === 'lost') return <span class="skybox"><span class="sky none"><Icon n="cloud" size={20} />沒查天氣</span><small>「{sky.ask!.name}」在哪個城市？</small></span>
  // 離查過的主要城市太遠（沖繩不是東京），就不拿整國的平均來充數
  const c = sky.state === 'far' && sky.ask && !farOff({ id: '', nights: 1, place: sky.ask.place, name: sky.ask.name, at: sky.ask.at }) ? climateOf(sky.ask.place, +sky.ask.date.slice(5, 7)) : null
  return <span class="skybox"><span class="sky none">{sky.state === 'past' ? '過去的日子沒有預報' : '還沒有預報'}</span>{c && <small>往年 {c.month} 月 {c.low}–{c.high}°（{c.city.split('，')[0]}）</small>}</span>
}

/** 一個改法：圖、名字、原本和改成什麼、一句理由。 */
const Row = ({ p, first = false }: { p: Plan; first?: boolean }) => <span class="plan"><span class="pic"><Icon n={p.icon} size={30} /></span><span>{first && <small>建議</small>}<b>{p.label}</b>{p.lines.map((l) => <span class="chg" key={l.time + l.was}><time>{l.time}</time>{l.was && <s>{l.was}</s>}{l.was && <Icon n="next" size={14} />}{l.now}</span>)}<small>{p.note}</small></span></span>

/** 計畫要變：下雨了、累了。先建議一個，其他收起來；改了馬上能復原。 */
export function PlanB({ trip, sky, at, edit, ahead = false }: { trip: Trip; sky: SkyNow; at: string; edit: boolean; /** 前一晚看明天 */ ahead?: boolean }) {
  const [why, setWhy] = useState<Why | null>(null)
  const ask = (w: Why) => query<Plan[]>(trip, 'trip.planb', { at, why: w, sky: sky.days })
  // 預報說會下雨，而且真的有事會淋到，才主動說
  const warn = isWet(sky.today) && ask('rain').length > 0, [top, ...rest] = why ? ask(why) : []
  const undone = new Set(trip.log.map((l) => l.undoes)), last = trip.log.at(-1), just = last?.action === 'day.adapt' && !undone.has(last.id) ? last : null
  const use = (p: Plan) => { if (edit ? act('day.adapt', p.input) : act('proposal.add', { text: `${why === 'rain' ? '下雨了' : '有人累了'}，${p.label}`, on: p.input.day })) { setWhy(null); if (!edit) toast('傳給大家了，等開團的人決定') } }
  if (ahead && !warn && !just) return null
  return <section class="planb" aria-label="計畫要改">
    {just && !why && <p class="just"><Icon n="check" size={20} /><span>改好了：{just.summary}</span>{edit && <button onClick={() => act('trip.undo', { id: just.id })}><Icon n="undo" size={18} />復原</button>}</p>}
    {warn && !why && !just && <button class="wide rainy" onClick={() => setWhy('rain')}><Icon n={SKY[sky.today!.sky][0]} size={26} /><span>{ahead ? '明天' : ''}大約 {sky.today!.wet!.from} 起{SKY[sky.today!.sky][1]}</span><b>看怎麼改</b></button>}
    {!ahead && <div class="whys" role="group" aria-label="計畫有變">{!(warn && !why && !just) && <button aria-pressed={why === 'rain'} onClick={() => setWhy(why === 'rain' ? null : 'rain')}><Icon n="umbrella" size={22} />下雨了</button>}<button aria-pressed={why === 'tired'} onClick={() => setWhy(why === 'tired' ? null : 'tired')}><Icon n="rest" size={22} />有人累了</button></div>}
    {why && <div class="card plans">{top ? <>
      <Row p={top} first />
      <button class="wide yes" onClick={() => use(top)}><Icon n="check" />{edit ? '就這個' : '提議這個'}</button>
      {rest.length > 0 && <details class="bestmore"><summary>還有 {rest.length} 種改法<Icon n="next" size={18} /></summary>{rest.map((p) => <button key={p.id} onClick={() => use(p)}><Row p={p} /></button>)}</details>}
      <p class="fine">照規則從你們的行程挑的，還不是 AI 想的{edit && '。改了可以復原'}</p></> : <p class="hint">{why === 'rain' ? '今天剩下的不怕雨，或已經訂好了，不用改。' : '剩下的都訂好了，沒有能改的。'}</p>}
      {ahead && <button class="text" onClick={() => setWhy(null)}>先不改</button>}</div>}
  </section>
}
