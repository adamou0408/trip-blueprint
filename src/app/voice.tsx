import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from './art'
import { toast } from './store'

interface Recognizer { lang: string; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const w = window as unknown as Record<string, (new () => Recognizer) | undefined>
const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition
const TOLD = 'trip-blueprint:voice'
let told = false
try { told = localStorage.getItem(TOLD) === '1' } catch { /* 每次打開都說明一次 */ }

/** 說的話只填進格子，人看過再送出。瀏覽器不支援就不顯示，可用鍵盤的麥克風。 */
export function Mic({ label, onText }: { label: string; onText: (s: string) => void }) {
  const [on, setOn] = useState(false)
  const rec = useRef<Recognizer | null>(null)
  const say = useRef(onText); say.current = onText
  useEffect(() => () => { if (rec.current) { rec.current.onresult = null; rec.current.stop() } }, [])
  if (!Speech) return null
  const go = () => {
    if (on) return rec.current?.stop()
    if (!told) { told = true; try { localStorage.setItem(TOLD, '1') } catch { /* 同上 */ } return toast('聲音可能傳到瀏覽器的語音服務。再按一次開始') }
    const r = (rec.current = new Speech())
    r.lang = 'zh-TW'
    r.onresult = (e) => say.current(Array.from(e.results, (x) => x[0]!.transcript).join(''))
    r.onend = () => setOn(false)
    r.onerror = (e) => { setOn(false); if (e.error !== 'aborted') toast(e.error === 'no-speech' ? '沒聽到，再試一次' : '這裡不能用語音，改用鍵盤上的麥克風') }
    try { r.start(); setOn(true) } catch { toast('這裡不能用語音，改用鍵盤上的麥克風') }
  }
  return <button type="button" class={`mic ${on ? 'on' : ''}`} aria-label={label} aria-pressed={on} onClick={go}><Icon n="mic" /></button>
}
