import type { Board, Mark, Option } from '../core/best'
import { pickOf } from '../core/best'
import type { ComponentChildren } from 'preact'
import type { Range } from '../core/types'
import { Icon } from './art'
import { span } from './ui'
import './best.css'

const KNOWN: Record<Mark['known'], string> = { checked: '查到的', rule: '', estimate: '估計', none: '沒查到' }
const mins = (r: Range) => { const f = (n: number) => (n >= 90 ? `${+(n / 60).toFixed(1)} 小時` : `${Math.round(n)} 分`); return f(r[0]) === f(r[1]) ? f(r[0]) : `${f(r[0])}到${f(r[1])}` }
/** 錢和時間一眼看完；估的一定寫估計。 */
function Numbers({ o }: { o: Option }) {
  if (!o.price && !o.mins && !o.save) return null
  return <p class="nums">{o.mins && <span><Icon n="clock" size={16} />{mins(o.mins)}</span>}{o.price && <span><Icon n="coin" size={16} />{o.price[1] ? `${o.per ?? ''} ${span(o.price)} 元` : '不用錢'}</span>}{o.save && <span><Icon n="coin" size={16} />省 {span(o.save)} 元</span>}{KNOWN[o.known] && <em>{KNOWN[o.known]}</em>}</p>
}
const Marks = ({ list }: { list: Mark[] }) => list.length ? <ul class="bestmarks">{list.map((m) => <li key={m.text} class={m.tone ?? ''}><Icon n={m.tone === 'good' ? 'check' : m.tone === 'bad' ? 'alert' : 'hint'} size={16} /><span>{m.text}{KNOWN[m.known] && m.known !== 'checked' && <small>{KNOWN[m.known]}</small>}</span>{m.src && <a href={m.src.url} target="_blank" rel="noreferrer" aria-label={`${m.src.title}，來源`}>來源</a>}</li>)}</ul> : null

/**
 * 只推薦一個：一張圖、一個名字、一句理由。其他選項和沒選的原因收著，想看才點。
 * icon 決定每個選項的圖；accept 是「就這個」，choose 是換一個，沒給就是看看而已。採用後要做什麼由呼叫的地方決定。
 */
export function BestOne({ title, board, icon, accept, choose, strict, extra }: { title: string; board: Board; icon: (id: string) => string; accept?: (() => void) | undefined; choose?: ((o: Option) => void) | undefined; /** 可以一個一個加的（省錢）：不行的就是用不到，不放「還是選」 */ strict?: boolean; /** 每個選項後面多放一個小按鈕 */ extra?: (o: Option) => ComponentChildren }) {
  const top = pickOf(board), rest = board.options.filter((o) => o !== top)
  return <article class="bestone" aria-label={title}>
    <div class="bestmain"><span class={`bestpic ${top ? '' : 'nobest'}`}><Icon n={top ? icon(top.id) : 'alert'} size={34} /></span><div><small>{title}</small><b>{top?.name ?? '沒有適合的'}</b>{top && <p>{top.why}</p>}{top && <Numbers o={top} />}</div></div>
    {top && board.unknown.length > 0 && <p class="hint">先推薦這個，還沒查到{board.unknown.join('、')}</p>}
    {top && accept && <button class={strict ? 'wide' : 'primary wide'} aria-label={`${title}就用${top.name}`} onClick={accept}><Icon n="check" />就這個</button>}
    <details class="bestmore"><summary>看過 {board.options.length} 種{rest.length > 0 && '，其他為什麼沒選'}<Icon n="next" size={18} /></summary>
      {top && <Marks list={top.marks} />}{top && extra?.(top)}
      <ul class="bestrest">{rest.map((o) => <li key={o.id} class={o.no ? 'cannot' : ''}><Icon n={icon(o.id)} size={24} /><div><b>{o.name}{o.no && <em>{strict ? '用不到' : '不行'}</em>}</b><p>{o.no || o.why}</p><Numbers o={o} /><Marks list={o.marks} /></div>{choose && !(strict && o.no) && <button class={o.no ? 'text' : ''} aria-label={`${title}${strict ? '用' : '改成'}${o.name}`} onClick={() => choose(o)}>{o.no ? '還是選' : strict ? '就這個' : '改這個'}</button>}{extra?.(o)}</li>)}</ul>
    </details>
  </article>
}
