import { beforeAll, describe, expect, it } from 'vitest'
import { open, seal, type Sealed } from './crypto'
import type { Event } from './events'
import { CIRCLE, clockAt, event, NINE_AM, PHONE_A, PHONE_B, uuid } from './testing'

const newKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
const toBytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const byteLength = (base64: string) => toBytes(base64).length
const flipFirstByte = (base64: string) => toBase64(toBytes(base64).map((b, i) => (i === 0 ? b ^ 1 : b)))

const original: Event = event(1, 0, 'profileSet', { field: 'plan', value: 'Call Zoë 🙂 first' })
let key: CryptoKey
let sealed: Sealed
beforeAll(async () => {
  key = await newKey()
  sealed = await seal(key, original)
})

describe('seal and open', () => {
  it('gives back the same event', async () => {
    expect(await open(key, sealed)).toEqual(original)
  })

  it('has exactly the fields agreed with the server, with iv and body as padded base64', () => {
    expect(Object.keys(sealed).sort()).toEqual(['body', 'circleId', 'clock', 'deviceId', 'id', 'iv'])
    expect(sealed).toMatchObject({ id: uuid(1), circleId: CIRCLE, deviceId: PHONE_A, clock: clockAt(NINE_AM) })
    const base64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
    expect(sealed.iv).toMatch(base64)
    expect(sealed.body).toMatch(base64)
    expect(byteLength(sealed.iv)).toBe(12)
    expect(byteLength(sealed.body)).toBeGreaterThan(16)
  })

  it('shows the server neither the type nor the data', () => {
    const readable = JSON.stringify(sealed) + atob(sealed.body)
    expect(byteLength(sealed.body)).toBeGreaterThan(16)
    expect(readable).not.toMatch(/profileSet|plan|Call/)
  })

  it('uses a new iv every time', async () => {
    const again = await seal(key, original)
    expect(again.iv).not.toBe(sealed.iv)
    expect(again.body).not.toBe(sealed.body)
  })

  // OperationError is what the browser throws when the encrypted data doesn't match its lock.
  it.each<[string, () => Partial<Sealed>]>([
    ['id', () => ({ id: uuid(2) })],
    ['clock', () => ({ clock: clockAt(NINE_AM + 1) })],
    ['circle', () => ({ circleId: uuid(3) })],
    ['device', () => ({ deviceId: PHONE_B })],
    ['iv', () => ({ iv: flipFirstByte(sealed.iv) })],
    ['body', () => ({ body: flipFirstByte(sealed.body) })],
  ])('fails to open when the %s was changed', async (_name, change) => {
    await expect(open(key, { ...sealed, ...change() })).rejects.toMatchObject({ name: 'OperationError' })
  })

  it('fails to open with another circle\'s key', async () => {
    await expect(open(await newKey(), sealed)).rejects.toMatchObject({ name: 'OperationError' })
  })

  it('refuses a time so far ahead that every phone taking it on could no longer save', async () => {
    const absurd = { ...original, clock: clockAt(999_999_999_999_999) }
    await expect(open(key, await seal(key, absurd))).rejects.toThrow('time')
    const wrongYear = { ...original, clock: clockAt(Date.UTC(2050, 0, 1)) }
    expect(await open(key, await seal(key, wrongYear))).toEqual(wrongYear)
  })

  it('keeps an event type it does not know', async () => {
    const future = event(4, 0, 'somethingNew', { hello: [1, 2] })
    expect(await open(key, await seal(key, future))).toEqual(future)
  })

  it('opens a known type with details it does not understand, so sync is not blocked', async () => {
    // `seal` would refuse this event, so lock it by hand the way a newer app might.
    const header = JSON.stringify([uuid(5), CIRCLE, PHONE_A, clockAt(NINE_AM)])
    const iv = new Uint8Array(12)
    const inside = { type: 'episodeEnded', data: { episodeId: 7 } }
    const body = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(header) },
      key, new TextEncoder().encode(JSON.stringify(inside)),
    )
    const fromNewerApp = {
      id: uuid(5), circleId: CIRCLE, deviceId: PHONE_A, clock: clockAt(NINE_AM),
      iv: toBase64(iv), body: toBase64(new Uint8Array(body)),
    }
    expect(await open(key, fromNewerApp)).toMatchObject(inside)
  })
})

describe('seal refuses events that would break on other phones', () => {
  it.each<[string, Partial<Event>]>([
    ['details that do not fit the type', { data: { field: 'plan', value: 42 } }],
    ['a clock in the wrong format', { clock: '9am' }],
    // PostgreSQL returns ids in lower case. The id is part of the lock, so upper case would never open again.
    ['an id in upper case', { id: PHONE_A.toUpperCase() }],
  ])('%s', async (_name, change) => {
    await expect(seal(key, { ...original, ...change })).rejects.toMatchObject({ name: 'ZodError' })
  })
})
