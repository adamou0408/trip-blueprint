import { expect, test } from 'vitest'
import { festivalsMet, look } from '../src/core/cares'
import { FESTIVALS } from '../src/core/festivals'
import { placeOf } from '../src/core/places'
import { borrowed, farOff, festivalNear } from '../src/core/wide'
import type { Stop } from '../src/core/types'

const stop = (name: string, place = 'japan') => ({ id: name, place, name, nights: 4 }) as unknown as Stop
const near = (name: string) => FESTIVALS.filter((f) => f.place === 'japan' && festivalNear(f, { stops: [stop(name)] })).map((f) => f.id)

test('去沖繩不拿東京的天氣、京都的節慶來充數', () => {
  expect(near('沖繩')).toEqual([])
  expect(near('京都')).toContain('gion')
  expect(near('日本').length).toBeGreaterThan(3)
  expect([farOff(stop('沖繩')), farOff(stop('大阪')), farOff(stop('日本')), farOff(stop('高雄', 'taiwan'))]).toEqual([true, false, false, false])
  const t = { members: [], days: 5, wishes: [], start: '2027-07-15', month: 7, cap: null }
  const see = (stops: Stop[]) => look('temp', placeOf('japan'), { t: { ...t, stops }, range: null, cheapest: 0 })
  expect(see([stop('沖繩')])).toMatchObject({ state: 'unknown', text: '還沒有沖繩的資料' })
  expect(see([stop('東京'), stop('沖繩')]).text).toContain('東京')
  expect(festivalsMet('japan', { ...t, stops: [stop('沖繩')] })).toEqual([])
  expect(borrowed({ stops: [stop('沖繩')] })).toContain('日本整體')
  expect(borrowed({ stops: [stop('京都')] })).toBe('')
})
