import { CAUSES } from 'engine'
import { describe, expect, it } from 'vitest'
import { CHECKS, SIGNS } from './words'

// Every sign on https://medlineplus.gov/ency/patientinstructions/000594.htm (read Dec 23, 2026), by our own ids.
// The first group is its "call 911" list, the second its "go to an emergency department or call 911" list.
const CALL = ['choking', 'notBreathing', 'poison', 'headInjury', 'neckOrBack', 'severeBurn', 'seizure', 'bleedingWontStop']
const GO = [
  'hardToBreathe', 'fainted', 'allergic', 'feverStiffNeck', 'feverWontDrop', 'hardToWake', 'suddenlyCant',
  'heavyBleeding', 'deepCut', 'seriousBurn', 'blood', 'brokenBone', 'nearBone', 'headacheOrChest', 'heartRacing',
  'vomitingWontStop', 'dryingOut',
]

describe('emergency signs', () => {
  it('cover every sign on the MedlinePlus page, in the same two groups', () => {
    const ids = (action: string) => SIGNS.filter((sign) => sign.action === action).map((sign) => sign.id)
    expect(ids('call')).toEqual(CALL)
    expect(ids('go')).toEqual(GO)
  })

  it('never use "none", which means no sign was picked', () => {
    expect(SIGNS.map((sign) => sign.id)).not.toContain('none')
  })
})

it('has a title, a name and instructions for every check', () => {
  for (const cause of CAUSES) {
    expect(CHECKS[cause].title, cause).toBeTruthy()
    expect(CHECKS[cause].name, cause).toBeTruthy()
    expect(CHECKS[cause].how, cause).toBeTruthy()
  }
})

it('gives every check a title of its own', () => {
  expect(new Set(CAUSES.map((cause) => CHECKS[cause].title)).size).toBe(CAUSES.length)
})

it('never diagnoses, names a medicine or says nothing is wrong', () => {
  const banned = /diagnos|nothing is wrong|tylenol|acetaminophen|paracetamol|ibuprofen|advil|motrin|aspirin|laxative|miralax|benadryl|\bmg\b|\bdose/i
  expect(JSON.stringify([CHECKS, SIGNS])).not.toMatch(banned)
})
