import { useState } from 'preact/hooks'
import type { Trip } from '../core/types'
import { Icon } from './art'
import { aiKey, toast } from './store'
import { Fold } from './ui'

/** 讓自己電腦上的 Claude 看得懂這趟、把缺的填成草稿。鑰匙只顯示這一次，隨時可以收回。 */
export function Connect({ trip }: { trip: Trip }) {
  const [cmd, setCmd] = useState('')
  const make = async () => { const token = await aiKey(trip, true); if (token) setCmd(`claude mcp add --scope user --transport http trip-blueprint ${location.origin}/api/mcp --header "Authorization: Bearer ${token}"`) }
  const grab = async (e: Event) => {
    try { await navigator.clipboard.writeText(cmd) } catch { (e.currentTarget as HTMLElement).parentElement!.querySelector('textarea')!.select(); if (!document.execCommand('copy')) return toast('長按上面的字來複製') }
    toast('複製好了')
  }
  return <Fold title="接上我電腦的 Claude" icon="chat">
    <p class="hint">Claude 只能看這一趟、填草稿。採用、定案、分享、刪除都還是你按。</p>
    {cmd ? <><textarea class="url" readOnly rows={4} aria-label="連接指令" value={cmd} /><button class="primary wide" onClick={(e) => void grab(e)}><Icon n="link" />複製</button><p class="hint">貼到電腦的終端機，再跟 Claude 說「幫我把旅行藍圖缺的填好」。這一串只出現這次，不要傳給別人。</p></> : <button class="primary wide" onClick={() => void make()}><Icon n="link" />做一把鑰匙</button>}
    <button class="wide" onClick={() => void aiKey(trip, false).then((ok) => { if (ok !== null) { setCmd(''); toast('收回了，Claude 連不進來了') } })}><Icon n="close" />收回鑰匙</button>
  </Fold>
}
