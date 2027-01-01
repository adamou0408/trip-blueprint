import { useState } from 'preact/hooks'
import { Icon } from './art'
import { aiKey, claim, isMe, kickOthers, pairCode, toast } from './store'
import { Fold } from './ui'

/** 讓自己電腦上的 Claude 看得懂自己的每一趟、把缺的填成草稿。接一次就好，鑰匙只顯示這一次，隨時可以收回。 */
export function Connect() {
  const [cmd, setCmd] = useState('')
  const make = async () => { const token = await aiKey(true); if (token) setCmd(`claude mcp add --scope user --transport http trip-blueprint ${location.origin}/api/mcp --header "Authorization: Bearer ${token}"`) }
  const grab = async (e: Event) => {
    try { await navigator.clipboard.writeText(cmd) } catch { (e.currentTarget as HTMLElement).parentElement!.querySelector('textarea')!.select(); if (!document.execCommand('copy')) return toast('長按上面的字來複製') }
    toast('複製好了')
  }
  return <Fold title="接上我電腦的 Claude" icon="chat">
    <p class="hint">接一次，你的每一趟都能用，之後新開的也算。Claude 只能看和填草稿，採用、定案、分享、刪除都還是你按。</p>
    {cmd ? <><textarea class="url" readOnly rows={4} aria-label="連接指令" value={cmd} /><button class="primary wide" onClick={(e) => void grab(e)}><Icon n="link" />複製</button><p class="hint">貼到電腦的終端機，再跟 Claude 說「幫我把旅行藍圖缺的填好」。以前接過的，先跑一次 claude mcp remove --scope user trip-blueprint。這一串只出現這次，不要傳給別人。</p></> : <button class="primary wide" onClick={() => void make()}><Icon n="link" />做一把鑰匙</button>}
    <button class="wide" onClick={() => void aiKey(false).then((ok) => { if (ok !== null) { setCmd(''); toast('收回了，Claude 連不進來了') } })}><Icon n="close" />收回鑰匙</button>
  </Fold>
}
/** 手機和電腦看同一批旅行：一台顯示號碼，另一台輸入。 */
export function Devices({ some }: { some: boolean }) {
  const [code, setCode] = useState(''), [typed, setTyped] = useState(''), [sure, setSure] = useState(false)
  return <Fold title="手機和電腦看同一批" icon="phone">
    {code ? <><p class="paircode" aria-label="號碼">{code.slice(0, 5)}-{code.slice(5)}</p><p class="hint">在另一台打開這個網站，把號碼打進同一個地方。十分鐘內有效，只能用一次，不要給別人。</p></>
      : some && <button class="primary wide" onClick={() => void pairCode().then((c) => c && setCode(c))}><Icon n="phone" />這台有旅行，給我號碼</button>}
    {!code && <form class="add" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void claim(typed).then((ok) => ok && setTyped('')) }}><input aria-label="另一台的號碼" autocomplete="off" autocapitalize="characters" maxLength={14} placeholder="另一台給的號碼" value={typed} onInput={(e) => setTyped(e.currentTarget.value)} /><button aria-label="接上另一台"><Icon n="check" /></button></form>}
    {!code && <p class="hint">只輸入你自己另一台上的號碼，兩台的旅行會合在一起</p>}
    {isMe() && (sure ? <button class="danger wide" onClick={() => { setSure(false); void kickOthers() }}>真的登出其他裝置和 Claude</button> : <button class="text" onClick={() => setSure(true)}>手機掉了，登出其他裝置</button>)}
  </Fold>
}
