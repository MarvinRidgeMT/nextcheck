import { open, seal, type Event, type Sealed } from 'log'
import { useSyncExternalStore } from 'react'
import {
  joinRecord, markSent, membership, nextToSend, saveReceived, shareRecord, type Membership, type Shared,
} from './db'
import { isDemo } from './demo'
import { linkFor, type Invitation } from './link'

// Sends this phone's events and fetches everyone else's. The server only ever gets scrambled events.
// Nothing here runs until someone taps "Share with another caregiver" or "Join".

const CHECK_EVERY = 5_000
/** Without this, one request that never ends would stop syncing for good. */
const GIVE_UP_AFTER = 10_000
/** How long someone who joins waits before the app opens without the news. */
const FIRST_FETCH_WAIT = 5_000
/** The most the server takes at once. */
const BATCH = 200

/** `behind` = the last try failed. `incomplete` = some events can't be read. `removed` = this phone is no longer let in. */
export type Sharing = 'off' | 'on' | 'incomplete' | 'behind' | 'removed'

let sharing: Sharing = 'off'
const listeners = new Set<() => void>()

export function useSharing(): Sharing {
  return useSyncExternalStore(subscribe, () => sharing)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setSharing(next: Sharing): void {
  if (next === sharing) return
  sharing = next
  listeners.forEach((listener) => listener())
}

/** Call once, after the store is open. */
export function startSync(): void {
  const whenVisible = () => { if (!document.hidden) syncSoon() }
  // Runs even while the live connection is open, so nothing depends on it.
  setInterval(whenVisible, CHECK_EVERY)
  document.addEventListener('visibilitychange', whenVisible)
  addEventListener('online', whenVisible)
  addEventListener('offline', whenVisible)
  whenVisible()
}

/** Syncs as soon as possible. Never throws. */
export function syncSoon(): void {
  if (!isDemo) void sync()
}

let running: Promise<void> | null = null
let isWanted = false

/** One sync at a time. A call during a sync makes it go round once more. */
function sync(): Promise<void> {
  isWanted = true
  running ??= syncWhileWanted()
  return running
}

async function syncWhileWanted(): Promise<void> {
  while (isWanted) {
    isWanted = false
    try {
      await syncOnce()
    } catch (error) {
      console.error('Could not sync', error)
      setSharing(error instanceof Refused && error.status === 401 ? 'removed' : 'behind')
    }
  }
  running = null // in the same step as the check above, so no call can slip in between
}

/** Once refused, a phone is never let back in, so don't keep asking. */
let refusedToken = ''

async function syncOnce(): Promise<void> {
  const member = await membership()
  if (!member || member.shared.token === refusedToken) return
  const { token, secret } = member.shared
  listen(token)
  const key = await importKey(secret)
  try {
    await sendAll(member, key)
    await fetchAll(member, key)
  } catch (error) {
    if (error instanceof Refused && error.status === 401) refusedToken = token
    throw error
  }
  setSharing((await membership())?.shared.hasMissed ? 'incomplete' : 'on')
}

async function sendAll({ circleId, shared: { token } }: Membership, key: CryptoKey): Promise<void> {
  for (;;) {
    const events = (await nextToSend(BATCH)).filter((event) => event.circleId === circleId)
    if (events.length === 0) return
    const sealed = await Promise.all(events.map((event) => seal(key, event)))
    await call('POST', '/events', { events: sealed }, token)
    await markSent(events.map((event) => event.id))
  }
}

interface Page { events: (Sealed & { seq: number })[]; head: number }

async function fetchAll({ circleId, deviceId, shared }: Membership, key: CryptoKey): Promise<void> {
  newestSeen = shared.seen
  for (;;) {
    const { events, head } = await call<Page>('GET', `/events?after=${newestSeen}`, undefined, shared.token)
    const last = events.at(-1)
    if (!last) return
    const theirs = events.filter((event) => event.deviceId !== deviceId)
    const opened = await Promise.all(theirs.map((event) => openOrSkip(key, circleId, event)))
    await saveReceived(circleId, opened.filter((event) => event !== null), last.seq, opened.includes(null))
    newestSeen = last.seq
    if (newestSeen >= head) return
  }
}

/** One broken event must not stop all the ones after it. */
async function openOrSkip(key: CryptoKey, circleId: string, sealed: Sealed): Promise<Event | null> {
  try {
    if (sealed.circleId !== circleId) throw new Error('It is from another circle')
    return await open(key, sealed)
  } catch (error) {
    console.error('Skipped an event that could not be read:', sealed.id, error)
    return null
  }
}

let newestSeen = 0
let line: { token: string; socket: WebSocket } | null = null

/** Opens the live connection if it isn't open. It only says that something is new; then we fetch it. */
function listen(token: string): void {
  if (line?.token === token) return
  line?.socket.close()
  const socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/live`)
  line = { token, socket }
  // Sent as a message, because addresses end up in logs.
  socket.onopen = () => socket.send(JSON.stringify({ token }))
  socket.onmessage = ({ data }) => { if (JSON.parse(data).head > newestSeen) syncSoon() }
  // The next check opens a new one.
  socket.onclose = () => { if (line?.socket === socket) line = null }
}

/** Makes an invite link that works once. The first one also puts this phone's record on the server. */
export async function createInvite(): Promise<string> {
  const { circleId, shared } = (await membership()) ?? (await createCircle())
  syncSoon()
  const { invite } = await call<{ invite: string }>('POST', '/invites', undefined, shared.token)
  return linkFor(location.origin, { circleId, invite, key: shared.secret })
}

async function createCircle(): Promise<Membership> {
  // New ids each time: if an earlier reply got lost, the server has already used up the old ones.
  const ids = { circleId: crypto.randomUUID(), deviceId: crypto.randomUUID() }
  const { token } = await call<{ token: string }>('POST', '/circles', ids)
  await shareRecord({ ...ids, shared: newMember(token, newSecret()) })
  const member = await membership()
  if (!member) throw new Error('Sharing was not saved')
  return member
}

/** Joins the record in an invite link, then fetches it. Throws `Refused` with 410 if the link is used up. */
export async function join({ circleId, invite, key }: Invitation, cancel: AbortSignal): Promise<void> {
  await sendWhatIsLeft()
  const ids = { circleId, deviceId: crypto.randomUUID() }
  const { token } = await call<{ token: string }>('POST', '/join', { ...ids, invite })
  cancel.throwIfAborted()
  await joinRecord({ ...ids, shared: newMember(token, key) })
  // Usually enough to show what was tried. On a bad connection the rest comes later.
  await Promise.race([sync(), new Promise((resolve) => setTimeout(resolve, FIRST_FETCH_WAIT))])
}

/** Leaving a shared record is final, so the others must get this phone's last events first. Throws if they can't. */
async function sendWhatIsLeft(): Promise<void> {
  const member = await membership()
  if (!member || member.shared.token === refusedToken) return
  try {
    await sendAll(member, await importKey(member.shared.secret))
  } catch (error) {
    if (!(error instanceof Refused && error.status === 401)) throw error // 401: it was removed from that record
  }
}

const newMember = (token: string, secret: string): Shared => ({ token, secret, seen: 0 })

/** The server answered, but not with yes. */
export class Refused extends Error {
  constructor(readonly status: number, path: string) {
    super(`The server answered ${status} to ${path}`)
  }
}

/** Every request to the server goes through here. */
async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  if (isDemo) throw new Error('The demo never talks to the server')
  const response = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? null : JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(GIVE_UP_AFTER),
  })
  if (!response.ok) throw new Refused(response.status, path.split('?')[0]!)
  return response.json()
}

// The key is 32 random bytes, written with letters that are safe in a link.
const newSecret = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

function importKey(secret: string): Promise<CryptoKey> {
  const bytes = Uint8Array.from(atob(secret.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
