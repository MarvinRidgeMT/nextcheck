import type { Daily } from 'engine'
import { describe, expect, it } from 'vitest'
import { changesNow, dayOf } from './days'
import { stateWith } from './testing'

const dec = (day: number) => `2026-12-${String(day).padStart(2, '0')}`
const noon = (day: number) => new Date(2026, 11, day, 12).getTime()
const usual = { date: dec(1), ate: true, stool: true, sleepHours: 9 }
const find = (daily: Daily[], day: number, name?: string) =>
  changesNow(stateWith({ daily, profile: { usual, ...(name && { name }) } }), noon(day))

it('uses the date on this phone, not the date in London', () => {
  expect(dayOf(new Date(2026, 11, 24, 23, 30).getTime())).toBe('2026-12-24')
  expect(dayOf(new Date(2026, 11, 24, 0, 30).getTime())).toBe('2026-12-24')
})

describe('changes', () => {
  const noStool = [20, 21, 22, 23].map((day) => ({ date: dec(day), stool: false }))

  it('are not hidden by a tap about something else', () => {
    const found = find([...noStool, { date: dec(24), ate: true }], 24)
    expect(found.map((change) => [change.signal, change.days])).toEqual([['stool', 4]])
    expect(found[0]!.text).toContain('Last logged Dec 23.')
  })

  it('never call an older day today', () => {
    expect(find([{ date: dec(23), ate: false }], 24)).toEqual([])
    expect(find([{ date: dec(24), ate: false }], 24)[0]!.text).toContain('not eating today')
  })

  it('are dropped once nobody has logged for days, because nobody knows', () => {
    expect(find(noStool, 26)).toHaveLength(1)
    expect(find(noStool, 27)).toEqual([])
  })

  it('use the person’s name', () => {
    expect(find([{ date: dec(24), ate: false }], 24, 'Maya $& B')[0]!.text).toMatch(/^This is different for Maya \$& B:/)
  })

  it('are none when nothing was logged', () => {
    expect(find([], 24)).toEqual([])
  })
})

it('shortens a very long name, so it can’t push out what changed', () => {
  const [change] = find([{ date: dec(24), ate: false }], 24, 'M'.repeat(200))
  expect(change!.text.indexOf('not eating')).toBeLessThan(80)
})
