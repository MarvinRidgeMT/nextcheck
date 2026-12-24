import { z } from 'zod'
import { CLOCK_PATTERN } from './clock'
import { CAUSES, type Daily, type Facts, type Interview } from './engineTypes'

/** One entry in the shared record. Never edited or deleted. */
export interface Event {
  id: string
  circleId: string
  deviceId: string
  clock: string
  type: string
  data: unknown
}

/** What a caregiver can fill in about the person. `name` is ours; the rest is the engine's Interview. */
export type Profile = Interview & { name: string }

const text = z.string().min(1)
const words = z.array(z.string())
const amount = z.number().nonnegative()
const cause = z.enum(CAUSES)
const day = z.iso.date()

const facts = z.object({
  hoursSinceMeal: amount.optional(),
  hoursSinceToilet: amount.optional(),
  daysSinceStool: amount.optional(),
  sleepHours: amount.optional(),
  feverC: z.number().optional(),
  loud: z.boolean().optional(),
}) satisfies z.ZodType<Facts>

const daily = z.object({
  date: day,
  ate: z.boolean().optional(),
  drank: z.boolean().optional(),
  sleepHours: amount.optional(),
  stool: z.boolean().optional(),
  same: z.boolean().optional(),
}) satisfies z.ZodType<Daily>

const profileSet = z.discriminatedUnion('field', [
  z.object({ field: z.enum(['name', 'plan']), value: z.string() }),
  z.object({ field: z.enum(['happy', 'upset', 'pain', 'helps', 'phones']), value: words }),
  z.object({ field: z.literal('pastCauses'), value: z.array(cause) }),
  z.object({ field: z.literal('usual'), value: daily }),
])

/** null takes an answer back, so nobody knows again. */
const dailyLogged = z.discriminatedUnion('signal', [
  z.object({ date: day, signal: z.enum(['ate', 'drank', 'stool', 'same']), value: z.boolean().nullable() }),
  z.object({ date: day, signal: z.literal('sleepHours'), value: amount.nullable() }),
])

/** What each known event type must contain (section 5 of the build plan). */
const DATA = {
  profileSet,
  dailyLogged,
  episodeStarted: z.object({ episodeId: text, facts, painSigns: z.boolean() }),
  /** `flag` is the sign that was picked, or 'none'. */
  redFlagAnswered: z.object({ episodeId: text, flag: text }),
  checkClaimed: z.object({ episodeId: text, causeId: cause, until: amount }),
  checkResult: z.object({ episodeId: text, causeId: cause, result: z.enum(['helped', 'didntHelp', 'couldntTry']) }),
  calmConfirmed: z.object({ episodeId: text, causeId: cause, stillCalm: z.boolean() }),
  /** `seen` = the emergency signs this answers on Get help, by event id. The first version didn't save it. */
  episodeEnded: z.object({ episodeId: text, reason: text, seen: z.array(text).optional() }),
  questionRaised: z.object({
    questionId: text,
    rule: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    about: text.optional(),
    text,
  }),
  questionAnswered: z.object({ questionId: text, answer: z.enum(['yes', 'no', 'waiting']) }),
}

export type EventType = keyof typeof DATA
export type EventData<T extends EventType> = z.infer<(typeof DATA)[T]>
export type KnownEvent = { [T in EventType]: Omit<Event, 'type' | 'data'> & { type: T; data: EventData<T> } }[EventType]

// Ids must be lower case: PostgreSQL returns them that way, and they are part of the encryption lock.
const id = z.uuid().regex(/^[^A-Z]*$/, 'Ids must be lower case')
const envelope = z.object({
  id, circleId: id, deviceId: id, clock: z.string().regex(CLOCK_PATTERN), type: text, data: z.unknown(),
})

const isKnownType = (type: string): type is EventType => Object.hasOwn(DATA, type)

/** Checks everything except the data. Used on events from other phones, which may run a newer version. */
export function checkEnvelope(event: Event): Event {
  envelope.parse(event)
  return event
}

/** The event with its data checked, or null when this version of the app can't use it. */
export function readKnown(event: Event): KnownEvent | null {
  if (!isKnownType(event.type)) return null
  const parsed = DATA[event.type].safeParse(event.data)
  return parsed.success ? { ...event, data: parsed.data } as KnownEvent : null
}

/** Checks an event this phone wrote. Throws rather than let a broken event reach the other phones. */
export function checkEvent(event: Event): Event {
  checkEnvelope(event)
  if (isKnownType(event.type)) DATA[event.type].parse(event.data)
  return event
}
