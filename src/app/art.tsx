import type { Wish } from '../core/types'
import type { Look } from '../core/festivals'
import type { Place } from '../core/places'

// 圖示與風景都是自己畫的，沒有外部圖片。
const I: Record<string, string> = {
  walk: 'M13 5.500a2 2 0 100-4 2 2 0 000 4zM13 8l-3 5 4 3 1 6M10 13l-3 9M13 8l4 4h3M13 8l-5 2-1 3', nap: 'M12 20a8 8 0 01-3-15.500A8 8 0 0019.500 15 8 8 0 0112 20zM15 4h5l-5 6h5', sick: 'M12 21a9 9 0 100-18 9 9 0 000 18zM7.500 9l2 1-2 1M16.500 9l-2 1 2 1M8 16c1.300-1.500 2.700-1.500 4 0s2.700 1.500 4 0', leafy: 'M5 19C4 10 10 4 20 4c0 10-6 16-15 15zM5 19l8-8', nut: 'M12 3l9 9-9 9-9-9zM12 8v5M12 16h.01', pram: 'M4 11h15a7.500 7.500 0 00-7.500-7.500V11M4 11c0 4 3 6 7.500 6s7.500-2 7.500-6M8 21a1.500 1.500 0 100-3 1.500 1.500 0 000 3zM15 21a1.500 1.500 0 100-3 1.500 1.500 0 000 3zM4 11L2 7', pill: 'M9 20a5 5 0 01-5-5c0-1.500.5-2.600 1.500-3.500l6-6a5 5 0 017 7l-6 6C11.600 19.500 10.400 20 9 20zM8.500 8.500l7 7',
  pick: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  needs: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 11a3 3 0 100-6M17.500 14.500c2.300.6 3.700 2.400 4 5.500',
  route: 'M6 19.500a2 2 0 100-4 2 2 0 000 4zM18 8.500a2 2 0 100-4 2 2 0 000 4zM8 17.500h7a3.500 3.500 0 000-7H9a3.500 3.500 0 010-4h7',
  book: 'M4 8a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4zM14 6.500v11',
  sights: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z',
  daily: 'M4 7a2 2 0 012-2h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2zM4 10h16M8 3v4M16 3v4M8 14h3M8 17h6',
  ready: 'M8 7V5.500A1.500 1.500 0 019.500 4h5A1.500 1.500 0 0116 5.500V7M5 7h14a1 1 0 011 1v11a1 1 0 01-1 1H5a1 1 0 01-1-1V8a1 1 0 011-1zM8.500 13.500l2.500 2.500 4.500-5',
  trip: 'M3 11l18-7-7 18-2.500-8z', review: 'M12 20s-8-4.800-8-10.500A4.300 4.300 0 0112 7a4.300 4.300 0 018 2.500C20 15.200 12 20 12 20z',
  move: 'M6 4h12a2 2 0 012 2v9a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2zM4 11h16M8 14h.01M16 14h.01M8 17l-2 3M16 17l2 3', stay: 'M3 19V6M3 15h18v4M21 15v-2a3 3 0 00-3-3h-7v5M7 12a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600z',
  food: 'M7 3v7a2 2 0 01-4 0V3M5 12v9M18 3c-2 1-3 3.500-3 6.500V13h3m0-10v18', ticket: 'M4 8a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4zM14 6.500v11', other: 'M5 12h.01M12 12h.01M19 12h.01',
  main: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z', easy: 'M5 19C4 10 10 4 20 4c0 10-6 16-15 15zM5 19l8-8', rest: 'M20 14.500A8.500 8.500 0 119.500 4a7 7 0 0010.500 10.500z',
  metro: 'M7 3h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V6a3 3 0 013-3zM4 11h16M12 3v8M8 14h.01M16 14h.01M8 17l-3 4M16 17l3 4', train: 'M4 17V9c0-4 3.500-6 8-6s8 2 8 6v8a1 1 0 01-1 1H5a1 1 0 01-1-1zM6.500 8h11v4h-11zM8 15h.01M16 15h.01M3 21h18',
  taxi: 'M4 17v-3l2-5a2 2 0 012-1.500h8A2 2 0 0118 9l2 5v3a1 1 0 01-1 1H5a1 1 0 01-1-1zM4.500 13.500h15M9 7.500V4.500h6v3M7 18v2M17 18v2', van: 'M2.500 16V7.500A1.500 1.500 0 014 6h11l4.500 5 2 1.500V16a1 1 0 01-1 1h-17a1 1 0 01-1-1zM3 11.500h16M9 6v5.500M15 6v5.500M7 19.500a2 2 0 100-4 2 2 0 000 4zM17 19.500a2 2 0 100-4 2 2 0 000 4z',
  bike: 'M6 19a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM18 19a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM6 15.500l3.500-7h6l2.500 7M9.500 8.500l3 7H6M12.500 15.500l3-7M15.500 8.500L14.500 5H17M8 8.500h3',
  cloud: 'M7 18a4.500 4.500 0 01-.5-9A6 6 0 0118 10.500a3.800 3.800 0 01-.5 7.500z',
  heart: 'M12 20s-7.500-4.500-7.500-10A4.200 4.200 0 0112 7a4.200 4.200 0 017.500 3c0 5.500-7.500 10-7.500 10z', mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21M9 21h6', shot: 'M5 5h14a1 1 0 011 1v12a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 16l5-5 4 4 2.500-2.500L20 16M15.500 9h.01', link: 'M10 14a4 4 0 005.700 0l3-3A4 4 0 0013 5.300l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1', hint: 'M9 18h6M10 21h4M8 14.500A6 6 0 1116 14.500c-.7.7-1 1.300-1 2H9c0-.7-.3-1.300-1-2z',
  sun: 'M12 16.5a4.500 4.500 0 100-9 4.500 4.500 0 000 9zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400', bag: 'M6 8h12l1 12H5zM9 8V6.500a3 3 0 016 0V8', phone: 'M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  check: 'M5 12.500l4.500 4.500L19 7.500', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', up: 'M12 19V5M6 11l6-6 6 6', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.500 2', swap: 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7', umbrella: 'M12 3v1M3 13a9 9 0 0118 0zM12 13v6a2 2 0 01-4 0', map: 'M9 4L3 6.500v13.500l6-2.500 6 2.500 6-2.500V4l-6 2.500zM9 4v13.500M15 6.500V20',
  plane: 'M10.500 13.500L3 11l1.500-1.500 7.500.5L16.500 5c1-1 2.800-1.300 3.500-1s0 2.500-1 3.500l-5 4.500.5 7.500L13 21z', pass: 'M6 3h12a1 1 0 011 1v16a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1zM12 13a3 3 0 100-6 3 3 0 000 6zM9 17h6', shield: 'M12 3l7.500 3v5.500c0 4.500-3 7.800-7.500 9.500-4.500-1.700-7.500-5-7.500-9.500V6z',
  coin: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9 9.500h6M9 13h6M12 7.500v9', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01', bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20.500h4', log: 'M5 5h14M5 10h14M5 15h9M5 20h6', chat: 'M4 5h16v11H9l-5 4z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', vote: 'M7 11v9H4v-9zM7 11l4-8c1.700 0 2.500 1 2.500 2.500V9H19a2 2 0 012 2.300l-1 6.500A2.500 2.500 0 0117.500 20H7',
  abroad: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', cities: 'M3 21V9l6-3v15M9 21V4l7 3v14M16 11l5 2v8M3 21h18', long: 'M4 7a2 2 0 012-2h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2zM4 10h16M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01', care: 'M8 8a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM8 8v7l-2 6M8 15l3 6M8 11l4 2M15 10v11M17.500 14a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600zM17.500 14v7',
  families: 'M2 12l5-5 5 5M4 10.500V19h6v-8.500M12 12l5-5 5 5M14 10.500V19h6v-8.500', drive: 'M4 16v-3l2-5.500A2 2 0 017.900 6h8.200A2 2 0 0118 7.500l2 5.500v3a1 1 0 01-1 1H5a1 1 0 01-1-1zM4.500 12.500h15M7 17v2M17 17v2M7.500 14.800h.01M16.500 14.800h.01', mountain: 'M2 20l7-13 4 7 2.500-4L22 20zM7 11l2 1.500 2-1.500',
  adult: 'M12 8a3 3 0 100-6 3 3 0 000 6zM7 22v-8a5 5 0 0110 0v8', elder: 'M10 8a3 3 0 100-6 3 3 0 000 6zM5 22v-8a5 5 0 019-3M17 22v-8a2 2 0 013 0', kid: 'M12 12a3 3 0 100-6 3 3 0 000 6zM8.500 22v-5a3.500 3.500 0 017 0v5',
  city: 'M3 21V9l6-3v15M9 21V4l7 3v14M16 11l5 2v8M3 21h18', nature: 'M2 20l7-13 4 7 2.500-4L22 20zM18 6.500a2 2 0 100-4 2 2 0 000 4z', sea: 'M2 15c2.500-2 4.500-2 7 0s4.500 2 7 0 4-2 6-1M2 20c2.500-2 4.500-2 7 0s4.500 2 7 0 4-2 6-1M12 10a4 4 0 118 0',
}
export function Icon({ n, size = 22 }: { n: string; size?: number }) {
  return <svg class="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={I[n] ?? I.other} /></svg>
}

const SKY: Record<Place['scene'], [string, string, string, string]> = {
  sea: ['#bfe6ea', '#f9dca0', '#2b8f9c', '#f3e0b5'], city: ['#cfd9f0', '#f7c9a8', '#52688f', '#33476b'], temple: ['#f8d9cf', '#fbeed6', '#c94f3c', '#6d8f6a'],
  canal: ['#f6d8b0', '#fbeed6', '#c8794a', '#3f8f9b'], peak: ['#c6e0f2', '#eef6f4', '#7b93a8', '#5a9467'], palm: ['#ffdca6', '#fff0d2', '#2f9480', '#37a3ae'],
}
const LOOK: Record<Look, [string, string]> = { sakura: ['#fbd5dc', '#fdeee0'], maple: ['#f6c79a', '#fdeccb'], lantern: ['#1d2b57', '#6a4a7c'], firework: ['#131f45', '#31457e'], snow: ['#22406b', '#8fb3d4'], gold: ['#9cc4de', '#f6e3b0'], water: ['#8fd0ea', '#e3f5f7'], balloon: ['#8ec3e6', '#fbe0c0'], confetti: ['#5a3b78', '#e79a7c'] }
const P7 = [[30, 30], [78, 58], [122, 22], [168, 66], [214, 30], [258, 70], [300, 40]] as const
/** 節慶只換天色和點綴，地方還是看得出來。 */
function Festive({ look }: { look: Look }) {
  if (look === 'sakura' || look === 'maple' || look === 'gold') {
    const [x, y] = look === 'sakura' ? ['#f29bb2', '#f9c3cf'] : look === 'gold' ? ['#d99a1c', '#f0c142'] : ['#d9542f', '#f0903a']
    return <g><path d="M22 150V70M298 150V78" stroke="#6b4a3c" stroke-width="8" />{[[4, 58, 26], [34, 44, 28], [56, 66, 20], [270, 70, 22], [296, 52, 30], [318, 70, 24]].map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} fill={i % 2 ? y : x} />)}{P7.map(([cx, cy], i) => <ellipse key={i} cx={cx} cy={cy + 40} rx="5" ry="3" transform={`rotate(${i * 40} ${cx} ${cy + 40})`} fill={i % 2 ? x : y} />)}</g>
  }
  if (look === 'water') return <g fill="#2f86c9">{P7.map(([x, y], i) => <path key={i} d={`M${x} ${y}q-11 16 0 22 11-6 0-22z`} transform={`rotate(${i % 2 ? 24 : -18} ${x} ${y})`} opacity=".85" />)}<path d="M24 120q40-64 92-58" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 13" /></g>
  if (look === 'balloon') return <g>{([[60, 44, 26, '#d9542f', '#f6c35b'], [158, 32, 20, '#3a76b8', '#fff'], [262, 50, 30, '#4c9a5f', '#f6c35b']] as const).map(([x, y, r, a, b]) => <g key={x}><path d={`M${x - r} ${y}a${r} ${r} 0 012 ${0}a${r} ${r} 0 0${1} ${r * 2 - 4} 0q-2 ${r * 0.9}-${r * 0.72} ${r * 1.35}h-${r * 0.5}q-${r * 0.7}-${r * 0.5}-${r * 0.76}-${r * 1.35}z`} fill={a} /><ellipse cx={x} cy={y} rx={r * 0.34} ry={r * 0.95} fill={b} opacity=".85" /><path d={`M${x - 5} ${y + r * 1.55}h10v8h-10z`} fill="#6b4a3c" /></g>)}</g>
  if (look === 'confetti') return <g>{[...P7, ...P7.map(([x, y]) => [x - 16, y + 34] as const), ...P7.map(([x, y]) => [x + 22, y + 10] as const)].map(([x, y], i) => <rect key={i} x={x} y={y} width="9" height="5" rx="1" fill={['#ffd166', '#ff8fa3', '#9be7ff', '#fff'][i % 4]} transform={`rotate(${i * 37} ${x} ${y})`} />)}</g>
  if (look === 'lantern') return <g>{P7.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="17" fill="#ffb648" opacity=".25" /><path d={`M${x - 8} ${y - 9}h16l-2 18h-12z`} fill="#ffc861" /><path d={`M${x - 4} ${y + 9}h8`} stroke="#e2583e" stroke-width="3" /></g>)}</g>
  if (look === 'firework') return <g fill="none" stroke-width="3" stroke-linecap="round">{([[70, 42, '#ffd166'], [170, 30, '#ff8fa3'], [258, 48, '#9be7ff']] as const).map(([x, y, k]) => <g key={x} stroke={k}>{[...Array(10)].map((_, i) => { const q = (i * Math.PI) / 5; return <path key={i} d={`M${x + 9 * Math.cos(q)} ${y + 9 * Math.sin(q)}L${x + 25 * Math.cos(q)} ${y + 25 * Math.sin(q)}`} /> })}</g>)}</g>
  return <g fill="#fff">{[...P7, ...P7.map(([x, y]) => [x + 20, y + 50] as const)].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 3 : 4.5} />)}</g>
}
/** 每個地方一張風景，讓人先用看的挑。 */
export function Scene({ kind, seed = '', look }: { kind: Place['scene']; seed?: string; look?: Look }) {
  const [, , c, d] = SKY[kind]
  const [a, b] = look ? LOOK[look] : SKY[kind]
  const id = `s-${kind}-${look ?? ''}-${seed}`
  const shift = [...seed].reduce((n, x) => n + x.charCodeAt(0), 0) % 5
  return (
    <svg class="scene" viewBox="0 0 320 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={a} /><stop offset="1" stop-color={b} /></linearGradient></defs>
      <rect width="320" height="150" fill={`url(#${id})`} />
      <circle cx={210 + shift * 15} cy={42 - shift * 2} r="17" fill="#fff6dc" />
      {kind === 'sea' && <><path d="M0 84l52-22 40 16 46-30 60 36z" fill="#6fa58c" /><rect y="84" width="320" height="66" fill={c} /><path d="M0 98q20-8 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" /><path d="M0 150q90-44 190-18 70 18 130 6v12z" fill={d} /><path d="M232 82l26 0-8 11h-22zM243 80V54l16 24z" fill="#fff" /></>}
      {kind === 'city' && <><path d="M0 150V92h26V70h30v32h22V48h34v50h20V76h28v40h24V38l15-16 15 16v66h22V66h32v34h22V82h30v68z" fill={c} /><path d="M0 150v-30h40v-16h34v20h46v-26h30v30h54v-18h36v14h80v26z" fill={d} /><path d="M86 60h6m8 0h6M86 74h6m8 0h6M208 52h6m8 0h6M208 68h6m8 0h6M268 80h6m-6 12h6" stroke="#ffe3a1" stroke-width="5" /></>}
      {kind === 'temple' && <><path d="M0 120l80-58 66 48 56-36 118 60v16H0z" fill="#a9bfa4" /><path d="M76 82q34-4 44-22 10 18 44 22l-8 8H84zM84 110q28-4 36-16 8 12 36 16l-6 7H90z" fill={c} /><path d="M98 90h44v6H98zM100 117h40v33h-40z" fill="#8c3527" /><path d="M0 150v-16q80-14 160-4t160-4v24z" fill={d} /><g fill="#f0a9b4"><circle cx="246" cy="104" r="17" /><circle cx="266" cy="98" r="20" /><circle cx="284" cy="108" r="16" /></g><path d="M265 112v28" stroke="#6b4a3c" stroke-width="5" /></>}
      {kind === 'canal' && <><path d="M0 110V52h44v-10h40v16h38v52zM198 110V46h42v12h38V38h42v72z" fill={c} /><path d="M122 110V62q38-24 76 0v48q-38-44-76 0z" fill="#e6b684" /><path d="M12 64h9v14h-9zM32 64h9v14h-9zM56 58h9v14h-9zM96 70h9v14h-9zM210 60h9v14h-9zM252 70h9v14h-9zM292 54h9v14h-9z" fill="#fff1d6" /><rect y="108" width="320" height="42" fill={d} /><path d="M96 126q52 16 112 0l10-10q-66 12-132 0z" fill="#22384a" /><path d="M176 122l22-40" stroke="#22384a" stroke-width="3" /></>}
      {kind === 'peak' && <><path d="M0 128L66 46l34 40 50-66 62 78 32-34 76 64v22H0z" fill={c} /><path d="M66 46l-20 25 14-5 10 9 12-9zM150 20l-25 33 15-7 12 12 14-12 12 8zM244 64l-14 15 14-4 15 5z" fill="#fff" /><path d="M0 150v-26q70-22 150-6t170-8v40z" fill={d} /><path d="M44 130l9-24 9 24zM64 134l8-20 8 20zM268 128l9-24 9 24z" fill="#36674a" /></>}
      {kind === 'palm' && <><path d="M170 96l40-34 30 20 34-22 46 36z" fill="#7fae8b" /><rect y="94" width="320" height="56" fill={d} /><path d="M0 150q60-50 170-26 90 18 150 8v18z" fill="#f6e1ae" /><path d="M78 136q-2-44 10-74" stroke="#7b5639" stroke-width="7" fill="none" /><path d="M88 62q-34-14-46 12 26-10 46-12zm0 0q34-16 48 10-26-8-48-10zm0 0q-16-30-42-20 24 6 42 20zm0 0q14-30 42-22-24 8-42 22z" fill={c} /></>}
      {look && <Festive look={look} />}
    </svg>
  )
}

/** 想要的旅行，一種一張圖。 */
export function WishArt({ kind }: { kind: Wish }) {
  if (kind === 'city' || kind === 'sea') return <Scene kind={kind} seed={`w${kind}`} />
  if (kind === 'culture' || kind === 'nature') return <Scene kind={kind === 'culture' ? 'temple' : 'peak'} seed={`w${kind}`} />
  const bg = { food: '#fbe3b8', snow: '#9fc3e0', park: '#cfe6f5', animal: '#d5e8c4', spa: '#f3d3c3' }[kind]
  const art = {
    food: <><path d="M105 62q-8-12 0-22t0-22M160 62q-8-12 0-22t0-22M215 62q-8-12 0-22t0-22" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" /><path d="M70 78h180q-6 60-62 60h-56q-56 0-62-60z" fill="#c9452c" /><ellipse cx="160" cy="78" rx="90" ry="14" fill="#f5c65b" /><path d="M110 76q14-10 28 0t28 0 28 0 24 0" fill="none" stroke="#a86a10" stroke-width="5" /><circle cx="196" cy="74" r="11" fill="#fff" /><circle cx="196" cy="74" r="5" fill="#f0903a" /><path d="M232 30l-54 46M248 38l-58 42" stroke="#6b4a3c" stroke-width="6" stroke-linecap="round" /></>,
    snow: <><path d="M0 150L90 40l58 66 54-62 118 106z" fill="#f4f9fd" /><path d="M90 40l58 66-30 44H0z" fill="#dceaf5" /><path d="M196 92l60 34" stroke="#c9452c" stroke-width="7" stroke-linecap="round" /><circle cx="226" cy="66" r="10" fill="#17324d" /><path d="M226 76l-8 24 14 12" fill="none" stroke="#c9452c" stroke-width="11" stroke-linecap="round" />{[[40, 28], [120, 22], [180, 30], [270, 26], [300, 70], [20, 74]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="#fff" />)}</>,
    park: <><path d="M150 76l-34 74M150 76l34 74" stroke="#24538c" stroke-width="7" /><circle cx="150" cy="72" r="52" fill="none" stroke="#24538c" stroke-width="6" />{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const q = (i * Math.PI) / 4, x = 150 + 52 * Math.cos(q), y = 72 + 52 * Math.sin(q); return <g key={i}><path d={`M150 72L${x} ${y}`} stroke="#24538c" stroke-width="3" /><circle cx={x} cy={y} r="11" fill={['#c9452c', '#f5c65b', '#3d8450', '#7459a8'][i % 4]} /></g> })}<path d="M236 150V104l26-26 26 26v46z" fill="#f29bb2" /><path d="M230 106l32-34 32 34z" fill="#c9452c" /></>,
    animal: <><path d="M0 124q80-26 160-8t160-6v40H0z" fill="#7fb069" /><path d="M118 118V84q0-16 18-16h54q14 0 14 16v34M132 118V96M190 118V96" fill="none" stroke="#a86a3a" stroke-width="14" stroke-linecap="round" /><path d="M130 72h66v24h-66z" fill="#a86a3a" /><path d="M196 78l16-34" stroke="#a86a3a" stroke-width="16" stroke-linecap="round" /><ellipse cx="222" cy="42" rx="20" ry="12" fill="#a86a3a" /><path d="M210 32l-8-20M206 22l-12-4M218 30l4-20M221 20l12-6" stroke="#6b4a3c" stroke-width="5" stroke-linecap="round" /><circle cx="226" cy="39" r="3" fill="#17324d" />{[[148, 80], [164, 88], [178, 78]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" fill="#fff" />)}</>,
    spa: <><path d="M110 66q-10-14 0-26t0-26M160 60q-10-14 0-26t0-26M210 66q-10-14 0-26t0-26" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" /><ellipse cx="160" cy="112" rx="128" ry="34" fill="#7d8b95" /><ellipse cx="160" cy="106" rx="108" ry="25" fill="#6cc0c6" /><circle cx="150" cy="86" r="17" fill="#f2c9a5" /><path d="M133 82q2-18 17-18t17 18z" fill="#17324d" /><path d="M138 64h24v8h-24z" fill="#fff" /></>,
  }[kind]
  return <svg class="scene" viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="320" height="150" fill={bg} />{art}</svg>
}
