// A hybrid logical clock: phone time + counter + device id, for example
//   001798102800000:00000:a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d
// The numbers have a fixed width, so comparing two clocks with < puts them in order.

const MS_DIGITS = 15
const COUNTER_DIGITS = 5
const MAX_COUNTER = 10 ** COUNTER_DIGITS - 1

export const CLOCK_PATTERN = new RegExp(`^(\\d{${MS_DIGITS}}):(\\d{${COUNTER_DIGITS}}):(.+)$`)

function read(clock: string): { ms: number; counter: number } {
  const match = CLOCK_PATTERN.exec(clock)
  if (!match) throw new Error(`Cannot read this event clock: "${clock}"`)
  return { ms: Number(match[1]), counter: Number(match[2]) }
}

function write(ms: number, counter: number, deviceId: string): string {
  return `${String(ms).padStart(MS_DIGITS, '0')}:${String(counter).padStart(COUNTER_DIGITS, '0')}:${deviceId}`
}

/** The time part of a clock, in epoch milliseconds. It can be off if a phone's clock was wrong. */
export function timeOf(clock: string): number {
  return read(clock).ms
}

/** The clock for a new event on this phone. `last` is the newest clock it has written or received, or '' if none. */
export function tick(last: string, deviceId: string, now: number): string {
  const time = Math.floor(now)
  if (last === '') return write(time, 0, deviceId)
  const { ms, counter } = read(last)
  if (time > ms) return write(time, 0, deviceId)
  return counter < MAX_COUNTER ? write(ms, counter + 1, deviceId) : write(ms + 1, 0, deviceId)
}

/** Call for every event that arrives. The result becomes `last`, so this phone's next event sorts after it. */
export function receive(last: string, remote: string, deviceId: string, now: number): string {
  return tick(last > remote ? last : remote, deviceId, now)
}
