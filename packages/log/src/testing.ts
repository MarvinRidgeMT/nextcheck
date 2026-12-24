// Helpers for tests only. Not exported from the package. Everyone and everything here is made up.
import type { Event } from './events'

export const CIRCLE = '7b0c1f4e-2d3a-4c5b-8e6f-9a0b1c2d3e4f'
export const PHONE_A = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
export const PHONE_B = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'

/** 9:00 on Dec 24, 2026 (UTC). */
export const NINE_AM = Date.UTC(2026, 11, 24, 9)
export const MINUTE = 60_000
export const HOUR = 60 * MINUTE

/** Written out by hand, not with `tick`, so the replay tests don't depend on the clock code. */
export function clockAt(ms: number, deviceId = PHONE_A, counter = 0): string {
  return `${String(ms).padStart(15, '0')}:${String(counter).padStart(5, '0')}:${deviceId}`
}

export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
}

/** One event, `minute` minutes after 9:00. */
export function event(n: number, minute: number, type: string, data: unknown, deviceId = PHONE_A): Event {
  return { id: uuid(n), circleId: CIRCLE, deviceId, clock: clockAt(NINE_AM + minute * MINUTE, deviceId), type, data }
}
