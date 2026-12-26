import { Dexie, liveQuery, type Table } from 'dexie'
import { checkEvent, replay, tick, timeOf, type Event, type EventData, type EventType, type State } from 'log'
import { useSyncExternalStore } from 'react'
import { isDemo, isDemoStart } from './demo'
import { mayasEvents } from './maya'
import { syncSoon } from './sync'

// Everything is saved on this phone first. The screens only ever see `State`, rebuilt from the saved events.

/**
 * Set once this phone shares its record. `seen` is the number of the last event fetched from the server.
 * `hasMissed` = at least one of them could not be read.
 */
export interface Shared { token: string; secret: string; seen: number; hasMissed?: boolean }
interface Settings {
  key: 'me'; deviceId: string; circleId: string; clockOffset: number; shared?: Shared
  /** What `circleId` was before this phone shared its own record. Not set after joining somebody else's. */
  sharedFrom?: string
}
export type Membership = Pick<Settings, 'deviceId' | 'circleId'> & { shared: Shared }

/** The demo has a database of its own, picked before anything is opened, so nothing in it can touch a real record. */
const db = new Dexie(isDemo ? 'nextcheck-demo' : 'nextcheck') as Dexie & {
  log: Table<Event, string>
  phone: Table<Settings, string>
  /** Ids of events the server doesn't have yet. */
  unsent: Table<{ id: string }, string>
}
db.version(1).stores({ events: 'id, clock', settings: 'key' })
// New names, because a tab still running the first version would go on writing to the old ones,
// where nothing would be shared. Now its saves fail and it says so.
db.version(2).stores({
  events: null, settings: null, log: 'id, clock, circleId', phone: 'key', unsent: 'id',
}).upgrade(async (tx) => {
  const events = await tx.table<Event>('events').toArray()
  await tx.table('log').bulkAdd(events)
  await tx.table('unsent').bulkAdd(events.map(({ id }) => ({ id })))
  await tx.table('phone').bulkAdd(await tx.table('settings').toArray())
})

let me: Settings = { key: 'me', deviceId: '', circleId: '', clockOffset: 0 }
let state: State = replay([])
let shownEvents = 0
const listeners = new Set<() => void>()

/** Loads the record. Call once, before the first screen, so an open episode shows at once. */
export async function openStore(): Promise<void> {
  if (isDemo) await openDemo()
  else {
    await db.transaction('rw', db.phone, async () => {
      if (!(await db.phone.get('me'))) await db.phone.add(newPhone())
    })
  }
  show(await load())
  // Also hears about events saved by another tab.
  liveQuery(load).subscribe({ next: show, error: console.error })
  // Without this the browser may delete the record when the phone is low on space.
  if (!isDemo) navigator.storage?.persist?.().catch(console.error)
}

const newPhone = (): Settings =>
  ({ key: 'me', deviceId: crypto.randomUUID(), circleId: crypto.randomUUID(), clockOffset: 0 })

/**
 * Fills the demo's database with Maya, over whatever was done in it before. The new record has a new id,
 * so another tab with the demo open shows it too.
 */
async function openDemo(): Promise<void> {
  if (!isDemo) throw new Error('This would empty a real record')
  await db.transaction('rw', db.phone, db.log, db.unsent, async () => {
    if (!isDemoStart() && await db.phone.get('me')) return
    const maya = newPhone()
    const { deviceId, circleId } = maya
    await Promise.all([db.phone.clear(), db.log.clear(), db.unsent.clear()])
    await db.phone.add(maya)
    let clock = ''
    await db.log.bulkAdd(mayasEvents(Date.now()).map(({ at, type, data }) => {
      clock = tick(clock, deviceId, at)
      return checkEvent({ id: crypto.randomUUID(), circleId, deviceId, clock, type, data })
    }))
  })
}

interface Saved { me: Settings; events: Event[] }

/** Only the current circle's events. A phone that joined another one keeps its old record, but doesn't show it. */
function load(): Promise<Saved> {
  return db.transaction('r', db.phone, db.log, async () => {
    const saved = await settings()
    return { me: saved, events: await db.log.where('circleId').equals(saved.circleId).toArray() }
  })
}

async function settings(): Promise<Settings> {
  const saved = await db.phone.get('me')
  if (!saved) throw new Error('The store is not open')
  return saved
}

export type NewEvent = { [T in EventType]: { type: T; data: EventData<T> } }[EventType]

/** Saves one event, then updates the screens. Throws if it could not be saved. */
export function append<T extends EventType>(type: T, data: EventData<T>): Promise<void> {
  return appendAll([{ type, data } as NewEvent])
}

/** Saves all of these or none, so the screens never see an answer that is only half saved. */
export async function appendAll(newEvents: NewEvent[]): Promise<void> {
  await db.transaction('rw', db.phone, db.log, db.unsent, async () => {
    const { deviceId, circleId } = await settings()
    let last = (await db.log.orderBy('clock').last())?.clock ?? ''
    for (const { type, data } of newEvents) {
      last = tick(last, deviceId, now())
      const id = crypto.randomUUID()
      await db.log.add(checkEvent({ id, circleId, deviceId, clock: last, type, data }))
      await db.unsent.add({ id })
    }
  })
  show(await load())
  syncSoon()
}

export function useCircle(): State {
  return useSyncExternalStore(subscribe, () => state)
}

/** The newest record. Screens use `useCircle`; this is for a save that has waited its turn. */
export const currentState = (): State => state
export const thisDevice = (): string => me.deviceId
export const thisCircle = (): string => me.circleId
/** Whether that id is the record on the screen. Sharing a record gives it a new id, but it is still about the same person. */
export const isThisRecord = (circleId: string): boolean => circleId === me.circleId || circleId === me.sharedFrom
export const isSharing = (): boolean => me.shared !== undefined

/** Use this instead of Date.now(): it keeps moving forward even if the phone's clock is put back. */
export const now = (): number => Date.now() + me.clockOffset

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function show({ me: saved, events }: Saved): void {
  const isSameRecord = saved.circleId === me.circleId
  me = { ...saved, clockOffset: Math.max(saved.clockOffset, me.clockOffset) }
  // Events are never removed, so a list that isn't longer is one we have already shown.
  if (isSameRecord && events.length <= shownEvents) return
  shownEvents = events.length
  state = replay(events)
  keepClockUp()
  listeners.forEach((listener) => listener())
}

/** If an event is ahead of this phone's clock, moves our time up to it, for good. */
export function keepClockUp(): void {
  if (state.lastClock === '') return
  const clockOffset = timeOf(state.lastClock) - Date.now()
  if (clockOffset <= me.clockOffset) return
  me = { ...me, clockOffset }
  // Only this field: the rest of `me` may be out of date.
  db.phone.update('me', { clockOffset }).catch(console.error)
}

// The rest is for sync.ts.

/** This phone's place in a shared record, or null while it isn't sharing. */
export async function membership(): Promise<Membership | null> {
  const { deviceId, circleId, shared } = await settings()
  return shared ? { deviceId, circleId, shared } : null
}

/**
 * Moves this phone's own record into a new circle the server has just made.
 * Nobody else has these events yet, so their labels can still change.
 */
export async function shareRecord({ deviceId, circleId, shared }: Membership): Promise<void> {
  await db.transaction('rw', db.phone, db.log, async () => {
    const saved = await settings()
    if (saved.shared) return // another tab got there first
    const own = await db.log.where('circleId').equals(saved.circleId).toArray()
    await db.log.bulkPut(own.map((event) => ({ ...event, circleId, deviceId })))
    await db.phone.update('me', { circleId, deviceId, shared, sharedFrom: saved.circleId })
  })
  show(await load())
}

/** Switches to someone else's record. This phone's own events stay saved, and are never sent. */
export async function joinRecord({ deviceId, circleId, shared }: Membership): Promise<void> {
  await db.transaction('rw', db.phone, db.unsent, async () => {
    await db.phone.update('me', { circleId, deviceId, shared, sharedFrom: undefined })
    await db.unsent.clear()
  })
  show(await load())
}

/** The oldest events the server doesn't have yet. */
export function nextToSend(limit: number): Promise<Event[]> {
  return db.transaction('r', db.log, db.unsent, async () => {
    const waiting = await db.log.bulkGet(await db.unsent.toCollection().primaryKeys())
    return waiting.filter((event) => event !== undefined).sort((a, b) => (a.clock < b.clock ? -1 : 1)).slice(0, limit)
  })
}

export const markSent = (ids: string[]): Promise<void> => db.unsent.bulkDelete(ids)

/** Saves events from other phones together with how far we have read, so none can be skipped. */
export async function saveReceived(circleId: string, events: Event[], seen: number, missedSome: boolean): Promise<void> {
  await db.transaction('rw', db.phone, db.log, async () => {
    const saved = await settings()
    if (saved.circleId !== circleId || !saved.shared) return // joined another record meanwhile
    await db.log.bulkPut(events)
    const hasMissed = missedSome || saved.shared.hasMissed === true
    await db.phone.update('me', { shared: { ...saved.shared, seen, hasMissed } })
  })
  show(await load())
}
