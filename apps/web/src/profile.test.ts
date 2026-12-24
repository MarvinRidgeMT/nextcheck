import { describe, expect, it } from 'vitest'
import { changedFields, draftOf } from './profile'

const TODAY = '2026-12-24'
const empty = draftOf({})

describe('saving their normal', () => {
  it('writes only what changed, so another phone’s answers are not overwritten', () => {
    const before = draftOf({ name: 'Maya', pain: ['Holds her ear'] })
    expect(changedFields(before, before, {}, TODAY)).toEqual([])
    expect(changedFields({ ...before, plan: ' Call Mum. ' }, before, {}, TODAY)).toEqual([
      { type: 'profileSet', data: { field: 'plan', value: 'Call Mum.' } },
    ])
  })

  it('reads one thing per line, without blanks or repeats', () => {
    expect(changedFields({ ...empty, pain: ' Hums\n\nHums\r\nHolds her ear ' }, empty, {}, TODAY)).toEqual([
      { type: 'profileSet', data: { field: 'pain', value: ['Hums', 'Holds her ear'] } },
    ])
  })

  it('leaves out what nobody answered, and never saves it as no', () => {
    expect(changedFields({ ...empty, sleep: '9', stool: 'no' }, empty, {}, TODAY)).toEqual([
      { type: 'profileSet', data: { field: 'usual', value: { date: TODAY, sleepHours: 9, stool: false } } },
    ])
  })

  it('keeps the parts of a usual day that another phone filled in meanwhile', () => {
    const theirs = { usual: { date: '2026-12-23', ate: true } }
    expect(changedFields({ ...empty, sleep: '9' }, empty, theirs, TODAY)[0]!.data)
      .toEqual({ field: 'usual', value: { date: TODAY, ate: true, sleepHours: 9 } })
  })

  it('can clear an answer', () => {
    const before = draftOf({ name: 'Maya', helps: ['Music'], usual: { date: TODAY, ate: true } })
    const cleared = changedFields({ ...before, name: '', helps: '', ate: '' }, before, { usual: { date: TODAY, ate: true } }, TODAY)
    expect(cleared.map((event) => event.data)).toEqual([
      { field: 'name', value: '' }, { field: 'helps', value: [] }, { field: 'usual', value: { date: TODAY } },
    ])
  })

  it('comes back the same after saving', () => {
    const profile = { name: 'Maya', phones: ['Mum 555-010-0199'], pastCauses: ['ear' as const], usual: { date: TODAY, sleepHours: 0.5, drank: false } }
    expect(draftOf(profile)).toMatchObject({ name: 'Maya', phones: 'Mum 555-010-0199', pastCauses: ['ear'], sleep: '0.5', drank: 'no', ate: '' })
  })
})
