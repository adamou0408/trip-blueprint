import type { SavingView } from '../core/saving'
import { wayOf } from '../core/saving'
import type { SavingWay, Trip } from '../core/types'
import { Icon } from './art'
import { BestOne } from './best'
import type { budget } from '../core/status'
import { act, query } from './store'
import { Card, span } from './ui'

const ICON: Record<SavingWay, string> = { date: 'daily', stay: 'stay', pass: 'move', meal: 'food', ticket: 'sights' }
/** 怎麼省：五種都看過，只先推薦一個；採用過的留一行，可以馬上復原。 */
export function Savings({ trip, edit }: { trip: Trip; edit: boolean }) {
  if (!trip.stops.length) return null
  const { board, got, total, note } = query<SavingView>(trip, 'saving.list'), adopt = (id: string) => act('saving.adopt', { id })
  // 超過預算的時候一定要說得出怎麼省；查不到就照實說
  const over = ['tight', 'over'].includes(query<ReturnType<typeof budget>>(trip, 'trip.budget').verdict ?? '')
  if (!board.pick && !got.length && !note && !over) return null
  return <Card title="怎麼省" icon="coin" cls="savings">
    {got.length > 0 && <ul class="savedlist">{got.map((x) => <li key={x.ref}><Icon n="check" size={18} /><span>{x.name}</span>{x.save && !x.sim && <small>約省 {span(x.save)}</small>}</li>)}</ul>}
    {total && <p class="hint">加起來估計省 {span(total)} 元，沒有從「花多少」扣掉</p>}
    {board.pick ? <BestOne title={got.length ? '還能再省' : '最值得先做'} board={board} icon={(id) => ICON[wayOf(id)]} accept={edit ? () => adopt(board.pick) : undefined} choose={edit ? (o) => adopt(o.id) : undefined} strict /> : over ? <p class="hint">還沒查到能省多少{!trip.start ? '，選好出發日就能比哪天便宜' : ''}</p> : !note && <p class="hint">五種省法都看過了，目前沒有更省的</p>}
    {note && !(over && !board.pick) && <p class="hint">{note}</p>}
  </Card>
}
