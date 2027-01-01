import { useState } from 'preact/hooks'
import type { Board } from '../core/best'
import { RIDE_ICON, type Ride } from '../core/ride'
import { bestOf } from '../core/topics'
import type { Trip } from '../core/types'
import { Icon } from './art'
import { BestOne } from './best'
import { act, query } from './store'

export const rideIcon = (id: string) => RIDE_ICON[id as Ride] ?? 'move'
/** 有人能開車才會不一樣的時候，才問這一句。 */
export function DriveAsk({ trip }: { trip: Trip }) {
  const { drive } = query<{ drive: string[] }>(trip, 'ride.look'), [no, setNo] = useState(false)
  if (!drive.length || no) return null
  return <div class="driveask" role="group" aria-label="有人會開車嗎"><p><Icon n="drive" size={22} /><span><b>有人會開車嗎？</b>{drive.slice(0, 3).join('、')}自己開比較方便</span></p><div><button onClick={() => act('groups.set', { groups: [...trip.groups, 'drive'] })}>有</button><button onClick={() => setNo(true)}>沒有</button></div></div>
}
/** 每一站當地怎麼移動：已經幫你看過全部，一站推薦一種，一次按好。 */
export function Around({ trip, edit }: { trip: Trip; edit: boolean }) {
  const look = query<{ boards: Board[] }>(trip, 'ride.look'), draft = trip.drafts.find((d) => d.field === 'ride' && d.options.length)
  const found = (draft?.options[0]?.calls[0]?.input as { boards?: Board[] } | undefined)?.boards
  const rows = trip.stops.map((s, i) => { const id = `ride:${s.id}`, kept = bestOf(trip, id); return { id, title: `${s.name}當地`, kept, board: kept ?? found?.find((b) => b.topic === id) ?? look.boards[i]! } })
  const open = rows.filter((r) => !r.kept), old = open.some((r) => trip.best[r.id])
  const keep = () => (draft ? act('draft.accept', { picks: [{ id: draft.id, options: [0] }] }) : act('best.set', { boards: open.map((r) => r.board) }))
  if (!rows.length) return null
  return <section class="card around" aria-label="到了當地怎麼移動"><h2 class="row"><span><Icon n="metro" />到了當地怎麼移動</span>{!open.length && <small>選好了</small>}</h2>
    {old && <p class="hint">人或路線改過，重新看過了</p>}
    {rows.map((r) => <BestOne key={r.id} title={r.title} board={r.board} icon={rideIcon} choose={edit && r.kept ? (o) => act('best.pick', { topic: r.id, id: o.id, sure: !!o.no }) : edit && !draft ? (o) => act('best.set', { boards: [{ ...r.board, options: r.board.options.map((x) => (x.id === o.id ? { ...x, no: '' } : x)), pick: o.id }] }) : undefined} />)}
    {edit && open.length > 0 && <button class="primary wide" onClick={keep}><Icon n="check" />{open.length > 1 ? `這 ${open.length} 站都照這樣` : '就照這樣'}</button>}
  </section>
}
