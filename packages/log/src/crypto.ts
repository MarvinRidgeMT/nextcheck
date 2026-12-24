import { timeOf } from './clock'
import { checkEnvelope, checkEvent, type Event } from './events'

/** What the server stores. `iv` and `body` are padded base64; `body` hides the event's type and data. */
export interface Sealed {
  id: string
  circleId: string
  deviceId: string
  clock: string
  iv: string
  body: string
}
type Header = Pick<Sealed, 'id' | 'circleId' | 'deviceId' | 'clock'>

const IV_BYTES = 12
/** Phones take on the newest time they receive. Much later than this and their next clocks would have too many digits. */
const LATEST_TIME = Date.UTC(2100, 0, 1)

const toBase64 = (bytes: Uint8Array): string =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
const fromBase64 = (base64: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))

/** The ids and clock are part of the lock, so the server can't swap or relabel events. */
function lock(iv: Uint8Array<ArrayBuffer>, { id, circleId, deviceId, clock }: Header): AesGcmParams {
  const header = JSON.stringify([id, circleId, deviceId, clock])
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(header) }
}

/** Encrypts an event for the server. Throws if the event is not valid. */
export async function seal(key: CryptoKey, e: Event): Promise<Sealed> {
  const { id, circleId, deviceId, clock, type, data } = checkEvent(e)
  const header = { id, circleId, deviceId, clock }
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const secret = new TextEncoder().encode(JSON.stringify({ type, data }))
  const body = await crypto.subtle.encrypt(lock(iv, header), key, secret)
  return { ...header, iv: toBase64(iv), body: toBase64(new Uint8Array(body)) }
}

/** Decrypts an event. Throws if the key is wrong or anything was changed. Unknown types are kept. */
export async function open(key: CryptoKey, s: Sealed): Promise<Event> {
  const { id, circleId, deviceId, clock } = s
  const header = { id, circleId, deviceId, clock }
  const secret = await crypto.subtle.decrypt(lock(fromBase64(s.iv), header), key, fromBase64(s.body))
  const { type, data } = JSON.parse(new TextDecoder().decode(secret))
  const event = checkEnvelope({ ...header, type, data })
  if (timeOf(clock) > LATEST_TIME) throw new Error('The time of this event cannot be right')
  return event
}
