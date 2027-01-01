import data from '../data/entry.json'
import { PLACES } from './places'
import type { EntryRule, Source, Trip } from './types'

/** 台灣護照的入境規定，逐國從官方網站抄下來。沒有官方依據的不放，例如澳門。 */
type Row = Omit<EntryRule, 'checkedAt'> & { sources: [string, string][] }
const rules = data.rules as unknown as Record<string, Row>
export const HOME_PASSPORT = '台灣'
/** 多洛米蒂在義大利，入境是同一件事。 */
export const entryKey = (place: string) => (place === 'dolomites' ? 'italy' : place)
/** 這趟要入境的國家，同一國只算一次。 */
export const entryPlaces = (t: Trip) => [...new Set(t.stops.map((s) => entryKey(s.place)))].filter((p) => p !== 'taiwan' && PLACES.some((x) => x.id === p))
export function knownEntry(place: string): { rule: Omit<EntryRule, 'checkedAt'>; sources: Source[] } | null {
  const r = rules[entryKey(place)]
  if (!r) return null
  const { sources, ...rule } = r
  return { rule, sources: sources.map(([title, url]) => ({ title, url, checkedAt: data.checkedAt })) }
}
