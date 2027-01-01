import { useState } from 'preact/hooks'
import type { Candidate } from '../core/estimate'
import { whereIs } from '../core/cities'
import type { Stop } from '../core/types'
import { Icon } from './art'
import { LAND } from './worldmap'

type View = 'world' | 'asia' | 'europe'
/** 一度幾格，和 worldmap.ts 產生時一樣；範圍是 [西, 南, 東, 北]。 */
const K: Record<View, number> = { world: 1, asia: 5, europe: 8 }
const BOX: Record<View, [number, number, number, number]> = { world: [-29, -46, 329, 76], asia: [91, -5, 149, 45], europe: [-9, 35.5, 29, 56] }
/** 針的位置；太近的稍微錯開，點得到比較重要。 */
const PIN: Record<string, [number, number]> = {
  taiwan: [121.5, 24], japan: [138.5, 36.3], korea: [127.5, 36.8], hongkong: [114.5, 23.4], macau: [110, 19.8], thailand: [100.5, 16], vietnam: [108, 13], singapore: [105, -0.2], malaysia: [101, 5.8],
  italy: [13.5, 41.6], dolomites: [13.5, 46.9], switzerland: [7, 46.9], usa: [-80, 27], canada: [-124, 55],
}
const EUROPE = ['italy', 'dolomites', 'switzerland'], FAR = [...EUROPE, 'usa', 'canada']
const X = (lon: number, k: number) => ((((lon + 30) % 360) + 360) % 360) * k, Y = (lat: number, k: number) => (90 - lat) * k
const WORD = { ok: '要注意的不多', mid: '要注意的比較多', bad: '官方橙色警示', out: '這次不適合' }
const toneOf = (c: Candidate) => (c.match === 'none' ? 'out' : c.tone)
const hoursOf = (list: Candidate[]) => { const h = list.flatMap((c) => c.place.hours ?? []); return h.length ? Math.min(...h) === Math.max(...h) ? `${h[0]} 時` : `${Math.min(...h)}–${Math.max(...h)} 時` : '' }

/** 真的世界地圖：飛多久、哪裡亮黃燈，一眼看完；點針看那個地方。 */
export function WorldMap({ list, at, pick, near, stops }: { list: Candidate[]; at: string; pick: (id: string) => void; near: boolean; stops: Stop[] }) {
  const [view, setView] = useState<View | null>(null)
  const went = stops.map((s) => s.place), auto: View | null = !went.length ? null : went.every((p) => !FAR.includes(p)) ? 'asia' : 'world'
  const v = view ?? auto ?? (near ? 'asia' : 'world'), k = K[v], [w, s, e, n] = BOX[v]
  const [x0, y0] = [X(w, k), Y(n, k)], W = (e - w) * k, H = (n - s) * k
  const pos = (lon: number, lat: number) => ({ left: `${((X(lon, k) - x0) / W) * 100}%`, top: `${((Y(lat, k) - y0) / H) * 100}%` })
  const group = (ids: (id: string) => boolean) => list.filter((c) => ids(c.place.id))
  const best = (g: Candidate[]) => (['ok', 'mid', 'bad', 'out'] as const).find((t) => g.some((c) => toneOf(c) === t)) ?? 'out'
  const pin = (c: Candidate) => <button key={c.place.id} class={`pin ${toneOf(c)} ${c.match === 'some' ? 'half' : ''}`} style={pos(...PIN[c.place.id]!)} aria-pressed={at === c.place.id} aria-label={`${c.place.name}，${WORD[toneOf(c)]}${c.warn[0] ? `，${c.warn[0]}` : ''}`} onClick={() => pick(c.place.id)}><i>{toneOf(c) === 'ok' ? <Icon n="check" size={14} /> : toneOf(c) === 'out' ? <Icon n="close" size={14} /> : '!'}</i><b>{c.place.name}{c.place.hours && <small>{c.place.hours[0]} 時</small>}</b></button>
  const zone = (name: string, to: View, g: Candidate[], lon: number, lat: number) => <button class={`pin zone ${best(g)}`} style={pos(lon, lat)} onClick={() => setView(to)}><i>{g.filter((c) => c.match !== 'none').length}</i><b>{name}<small>{hoursOf(g)}</small></b></button>
  const arc = (lon: number, lat: number) => { const [ax, ay, bx, by] = [X(121, 1), Y(24, 1), X(lon, 1), Y(lat, 1)]; return `M${ax} ${ay}Q${(ax + bx) / 2} ${Math.min(ay, by) - 26} ${bx} ${by}` }
  const asia = group((id) => !FAR.includes(id)), eu = group((id) => EUROPE.includes(id))
  // 路線：從台北出發，一站一站連起來再回家；同一個地方的號碼寫在一起
  const pts = stops.map((s) => whereIs(s)), xy = ([lat, lon]: [number, number]) => `${X(lon, k)} ${Y(lat, k)}`
  const dots = pts.map((p, i) => ({ p, n: String(i + 1) })).reduce<{ p: [number, number]; n: string }[]>((a, d) => { const o = a.find((x) => Math.hypot((x.p[0] - d.p[0]) * k, (x.p[1] - d.p[1]) * k) < (v === 'world' ? 5 : 7)); if (o) o.n += `·${d.n}`; else a.push({ ...d }); return a }, [])
  return <div class="world" id="world">
    <div class="seg" role="group" aria-label="看哪裡">{([['world', '世界'], ['asia', '亞洲'], ['europe', '歐洲']] as const).map(([x, t]) => <button key={x} aria-pressed={v === x} onClick={() => setView(x)}>{t}</button>)}</div>
    <div class={`globe ${v}`}><svg viewBox={`${x0} ${y0} ${W} ${H}`} aria-hidden="true"><path d={LAND[v]} />{v === 'world' && <g>{[[12, 46], [-80, 27], [-124, 55]].map(([a, b]) => <path key={a} class="arc" d={arc(a!, b!)} />)}</g>}{pts.length > 0 && <path class="went" d={`M${[[25, 121.5] as [number, number], ...pts, [25, 121.5] as [number, number]].map(xy).join('L')}`} />}</svg>
      {dots.map((d) => <span key={d.n} class="stopno" style={pos(d.p[1], d.p[0])}>{d.n}</span>)}
      {v === 'world' ? <>{zone('亞洲', 'asia', asia, 112, 14)}{zone('歐洲', 'europe', eu, 12, 46)}{group((id) => id === 'usa' || id === 'canada').map(pin)}<span class="home" style={pos(121, 24)} /></> : group((id) => (v === 'europe' ? EUROPE : asia.map((c) => c.place.id)).includes(id)).map(pin)}</div>
    <ul class="keys">{(['ok', 'mid', 'bad', 'out'] as const).filter((t) => list.some((c) => toneOf(c) === t)).map((t) => <li key={t} class={t}><i />{WORD[t]}</li>)}{list.some((c) => c.match === 'some') && <li class="half"><i />少一兩樣</li>}</ul>
  </div>
}
