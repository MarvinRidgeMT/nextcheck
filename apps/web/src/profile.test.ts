import { describe, expect, it } from 'vitest'
import { changedFields, draftOf, settle } from './profile'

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

describe('when another phone answers while the form is open', () => {
  const before = draftOf({ pain: ['Hums'], pastCauses: [] })
  const theirs = { pain: ['Hums', 'Curls up'], pastCauses: ['teeth' as const] }

  it('adds to their lists instead of replacing them', () => {
    const mine = { ...before, pain: 'Hums\nHolds her ear', pastCauses: ['ear' as const] }
    expect(changedFields(mine, before, theirs, TODAY).map((event) => event.data)).toEqual([
      { field: 'pain', value: ['Hums', 'Holds her ear', 'Curls up'] }, { field: 'pastCauses', value: ['ear', 'teeth'] },
    ])
  })

  it('keeps the order they were typed in, so the first number stays the first to call', () => {
    const phones = ['Mum 555-010-0199', 'Dad 555-010-0200']
    const from = draftOf({ phones })
    const saved = (text: string) => (changedFields({ ...from, phones: text }, from, { phones }, TODAY)[0]!.data as { value: string[] }).value
    expect(saved('Mum 555-010-0111\nDad 555-010-0200')).toEqual(['Mum 555-010-0111', 'Dad 555-010-0200'])
    expect(saved('Dad 555-010-0200\nMum 555-010-0199')).toEqual(['Dad 555-010-0200', 'Mum 555-010-0199'])
  })

  it('still removes what was removed here', () => {
    expect(changedFields({ ...before, pain: '' }, before, theirs, TODAY)[0]!.data).toEqual({ field: 'pain', value: ['Curls up'] })
  })
})

describe('what was typed but not finished', () => {
  const typing = { typed: { pain: 'Hums\n' }, base: { pain: '' } }

  it('is let go once it is saved, so the form follows the record again', () => {
    expect(settle(typing, typing.typed, true)).toEqual({ typed: {}, base: {} })
  })

  it('stays as typed when it was only saved because the app was put away', () => {
    expect(settle(typing, typing.typed, false)).toEqual({ typed: { pain: 'Hums\n' }, base: { pain: 'Hums\n' } })
  })

  it('stays if more was typed during the save', () => {
    const more = { typed: { pain: 'Hums\nCries' }, base: { pain: '' } }
    expect(settle(more, typing.typed, true)).toEqual({ typed: { pain: 'Hums\nCries' }, base: { pain: 'Hums\n' } })
  })
})
