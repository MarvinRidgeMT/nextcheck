import { Dexie, liveQuery, type Table } from 'dexie'
import { checkEvent, replay, tick, timeOf, type Event, type EventData, type EventType, type State } from 'log'
import { useSyncExternalStore } from 'react'
import { syncSoon } from './sync'

// Everything is saved on this phone first. The screens only ever see `State`, rebuilt from the saved events.

interface Settings { key: 'me'; deviceId: string; circleId: string; clockOffset: number }

const db = new Dexie('nextcheck') as Dexie & { events: Table<Event, string>; settings: Table<Settings, string> }
db.version(1).stores({ events: 'id, clock', settings: 'key' })

let me: Settings = { key: 'me', deviceId: '', circleId: '', clockOffset: 0 }
let state: State = replay([])
let shownEvents = 0
const listeners = new Set<() => void>()

/** Loads the record. Call once, before the first screen, so an open episode shows at once. */
export async function openStore(): Promise<void> {
  me = await db.transaction('rw', db.settings, async () => {
    const saved = await db.settings.get('me')
    if (saved) return saved
    const fresh: Settings = {
      key: 'me', deviceId: crypto.randomUUID(), circleId: crypto.randomUUID(), clockOffset: 0,
    }
    await db.settings.add(fresh)
    return fresh
  })
  show(await db.events.toArray())
  // Also hears about events saved by another tab.
  liveQuery(() => db.events.toArray()).subscribe({ next: show, error: console.error })
  // Without this the browser may delete the record when the phone is low on space.
  navigator.storage?.persist?.().catch(console.error)
}

export type NewEvent = { [T in EventType]: { type: T; data: EventData<T> } }[EventType]

/** Saves one event, then updates the screens. Throws if it could not be saved. */
export function append<T extends EventType>(type: T, data: EventData<T>): Promise<void> {
  return appendAll([{ type, data } as NewEvent])
}

/** Saves all of these or none, so the screens never see an answer that is only half saved. */
export async function appendAll(newEvents: NewEvent[]): Promise<void> {
  await db.transaction('rw', db.events, async () => {
    const { deviceId, circleId } = me
    let last = (await db.events.orderBy('clock').last())?.clock ?? ''
    for (const { type, data } of newEvents) {
      last = tick(last, deviceId, now())
      await db.events.add(checkEvent({ id: crypto.randomUUID(), circleId, deviceId, clock: last, type, data }))
    }
  })
  show(await db.events.toArray())
  syncSoon()
}

export function useCircle(): State {
  return useSyncExternalStore(subscribe, () => state)
}

export const thisDevice = (): string => me.deviceId

/** Use this instead of Date.now(): it keeps moving forward even if the phone's clock is put back. */
export const now = (): number => Date.now() + me.clockOffset

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function show(events: Event[]): void {
  // Events are never removed, so a list that isn't longer is one we have already shown.
  if (events.length <= shownEvents) return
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
  db.settings.put(me).catch(console.error)
}
