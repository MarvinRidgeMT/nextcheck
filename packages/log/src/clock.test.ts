import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { receive, tick, timeOf } from './clock'
import { clockAt, HOUR, NINE_AM, PHONE_A, PHONE_B } from './testing'

describe('tick', () => {
  it('uses the phone time for the first event', () => {
    expect(tick('', PHONE_A, NINE_AM)).toBe(clockAt(NINE_AM))
  })

  it('counts up when two events happen in the same millisecond', () => {
    expect(tick(clockAt(NINE_AM), PHONE_A, NINE_AM)).toBe(clockAt(NINE_AM, PHONE_A, 1))
  })

  it('never goes backwards when the phone clock is turned back', () => {
    expect(tick(clockAt(NINE_AM), PHONE_A, NINE_AM - HOUR) > clockAt(NINE_AM)).toBe(true)
  })

  it('still sorts later after the counter runs out', () => {
    const full = clockAt(NINE_AM, PHONE_A, 99_999)
    expect(tick(full, PHONE_A, NINE_AM)).toBe(clockAt(NINE_AM + 1))
  })

  it('refuses a clock it cannot read', () => {
    expect(() => tick('nonsense', PHONE_A, NINE_AM)).toThrow(/clock/i)
  })
})

describe('receive', () => {
  it('lets a phone 3 hours behind write events that sort after what it has seen', () => {
    const slowPhoneNow = NINE_AM - 3 * HOUR
    const fromA = tick('', PHONE_A, NINE_AM)
    const seen = receive(tick('', PHONE_B, slowPhoneNow), fromA, PHONE_B, slowPhoneNow)
    const fromB = tick(seen, PHONE_B, slowPhoneNow + 1000)
    expect(fromB > fromA).toBe(true)
  })

  it('works before this phone has written anything', () => {
    expect(receive('', clockAt(NINE_AM), PHONE_B, NINE_AM - HOUR) > clockAt(NINE_AM)).toBe(true)
  })

  it('sorts after both clocks, for any times and counters', async () => {
    const ms = fc.integer({ min: 0, max: 5 })
    const counter = fc.constantFrom(0, 1, 2, 99_998, 99_999)
    await fc.assert(fc.property(ms, counter, ms, counter, ms, (lastMs, lastCount, remoteMs, remoteCount, now) => {
      const last = clockAt(lastMs, PHONE_B, lastCount)
      const remote = clockAt(remoteMs, PHONE_A, remoteCount)
      const next = receive(last, remote, PHONE_B, now)
      expect(next > last && next > remote).toBe(true)
      expect(timeOf(next)).toBeGreaterThanOrEqual(now)
    }))
  })
})

it('reads the time back out of a clock', () => {
  expect(timeOf(clockAt(NINE_AM, PHONE_A, 7))).toBe(NINE_AM)
})
