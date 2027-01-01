import type { Best } from './best'
import { RIDES, rideTopics } from './ride'
import type { StationId, Trip } from './types'

/** 一個要推薦的題目。mark 寫這個推薦靠哪些條件，條件變了就要重看。 */
export interface Topic { id: string; title: string; mark: string }
/** 哪些東西用「推薦一個」。新的種類加在這裡就好：id 用「種類:哪一個」。 */
export interface TopicKind { name: string; station: StationId; of: (t: Trip) => Topic[]; /** 每一種都要看過才收 */ all?: readonly (readonly [string, string])[]; /** 換了之後，從哪一站開始要重新確認 */ touch?: StationId }
export const TOPICS: Record<string, TopicKind> = {
  ride: { name: '怎麼移動', station: 'book', of: rideTopics, all: RIDES, touch: 'daily' },
}
export const kindOf = (topic: string): TopicKind | undefined => { const k = topic.split(':')[0]!; return Object.hasOwn(TOPICS, k) ? TOPICS[k] : undefined }
export const topicAt = (t: Trip, topic: string) => kindOf(topic)?.of(t).find((x) => x.id === topic)
/** 採用過、條件也沒變的推薦。 */
export function bestOf(t: Trip, topic: string): Best | null { const b = t.best[topic]; return b && topicAt(t, topic)?.mark === b.mark ? b : null }
/** 這一種的每一題都定下來了。 */
export const allSet = (t: Trip, kind: string) => { const list = TOPICS[kind]!.of(t); return list.length > 0 && list.every((x) => t.best[x.id]?.mark === x.mark) }
