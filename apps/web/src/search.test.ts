import * as fc from 'fast-check'
import { CATALOG, CAUSES, DEFAULT_PRIOR, type Facts, type Tried } from 'engine'
import { describe, expect, it } from 'vitest'
import { CLAIM_LASTS, NO_REASON, openSearch, signsMeant, viewOf, type Offer } from './search'
import { episode, later, MINUTE, OTHER_PHONE, START, THIS_PHONE } from './testing'

const LOUD: Facts = { loud: true }
const claim = (cause: Tried['cause'], startedAt: number, deviceId = THIS_PHONE) =>
  ({ cause, until: startedAt + CLAIM_LASTS, deviceId })

function offerFor(ep: ReturnType<typeof episode>, now: number): Offer {
  const view = viewOf(ep, THIS_PHONE, now)
  if (view.name !== 'offer') throw new Error(`Expected an offer, got ${view.name}`)
  return view
}

describe('before any check', () => {
  it('is Home when no episode is open', () => {
    expect(viewOf(null, THIS_PHONE, START)).toEqual({ name: 'home' })
  })

  it('asks about emergency signs when nobody has yet', () => {
    expect(viewOf(episode({ redFlags: null }), THIS_PHONE, START).name).toBe('redFlags')
  })

  it('goes to Get help for any emergency sign, even with a check under way or "helped" waiting', () => {
    const ep = episode({
      redFlags: ['choking'],
      claims: [claim('ear', START)],
      tried: [{ cause: 'teeth', result: 'helped', at: START }],
    })
    expect(viewOf(ep, THIS_PHONE, later(1))).toEqual({ name: 'emergency', flags: ['choking'] })
  })
})

describe('offering a check', () => {
  it('offers one check with its reason when the choice is clear', () => {
    const offer = offerFor(episode({ facts: LOUD }), START)
    expect(offer.options).toEqual([{ cause: 'noise', reasons: ['It is loud where they are.'] }])
    expect(offer.sureness).toBe('good')
  })

  it('offers two on a close call, each with its own reasons', () => {
    const offer = offerFor(episode({ facts: { daysSinceStool: 4, hoursSinceToilet: 3 } }), START)
    expect(offer.sureness).toBe('close')
    expect(offer.options).toEqual([
      { cause: 'toilet', reasons: ['The last toilet trip or change was about 3 hours ago.'] },
      { cause: 'constipation', reasons: ['No stool logged for 4 days.'] },
    ])
  })

  it('says when nothing entered points to a check, unless this person’s own history does', () => {
    const ep = episode({ tried: [{ cause: 'ear', result: 'didntHelp', at: START }] })
    const plain = offerFor(ep, later(1)).options[0]!
    expect(plain.reasons).toEqual([NO_REASON])
    const known = { prior: DEFAULT_PRIOR, reasons: { [plain.cause]: 'It helped before.' } }
    const view = viewOf(ep, THIS_PHONE, later(1), undefined, known)
    expect(view).toMatchObject({ options: expect.arrayContaining([{ cause: plain.cause, reasons: ['It helped before.'] }]) })
  })

  it('does not offer a check another phone has just started', () => {
    const offer = offerFor(episode({ facts: LOUD, claims: [claim('noise', START, OTHER_PHONE)] }), later(1))
    expect(offer.options.map((option) => option.cause)).not.toContain('noise')
  })

  it('says there is nothing to offer when every check is closed', () => {
    const tried = CAUSES.map((cause): Tried => ({ cause, result: 'couldntTry', at: START }))
    expect(viewOf(episode({ tried }), THIS_PHONE, later(1))).toEqual({ name: 'nothingLeft', getHelp: 'empty' })
  })
})

describe('returning to the check this phone started', () => {
  const ep = episode({ facts: LOUD, claims: [claim('noise', START)] })

  it('shows it again with the same reason', () => {
    expect(viewOf(ep, THIS_PHONE, later(1))).toEqual({
      name: 'check', cause: 'noise', reasons: ['It is loud where they are.'], sureness: 'good', getHelp: null,
    })
  })

  it('still shows it after the 5 minute claim has run out', () => {
    expect(viewOf(ep, THIS_PHONE, later(12))).toMatchObject({ name: 'check', cause: 'noise' })
  })

  it('does not show the other phone\'s check as ours', () => {
    expect(viewOf(ep, OTHER_PHONE, later(1)).name).toBe('offer')
  })

  it('does not say the list ran dry while the last open check is being done', () => {
    const tried = CAUSES.filter((cause) => cause !== 'noise')
      .map((cause): Tried => ({ cause, result: 'couldntTry', at: START }))
    expect(viewOf({ ...ep, tried }, THIS_PHONE, later(1))).toMatchObject({ name: 'check', getHelp: null })
  })

  it('always shows what was offered, however the episode went and whichever option was picked', async () => {
    const anyTried = fc.array(fc.record({
      cause: fc.constantFrom(...CAUSES),
      result: fc.constantFrom('didntHelp' as const, 'couldntTry' as const),
      at: fc.integer({ min: 0, max: 40 }).map(later),
    }), { maxLength: 12 }).map((list) => list.toSorted((a, b) => a.at - b.at))
    const anyFacts = fc.record({
      hoursSinceMeal: fc.integer({ min: 0, max: 14 }), daysSinceStool: fc.integer({ min: 0, max: 7 }),
      sleepHours: fc.integer({ min: 0, max: 12 }), loud: fc.boolean(),
    }, { requiredKeys: [] })
    await fc.assert(fc.property(anyFacts, fc.boolean(), anyTried, fc.nat(1), fc.integer({ min: 0, max: 30 }), (facts, painSigns, tried, pick, wait) => {
      const before = episode({ facts, painSigns, tried })
      const view = viewOf(before, THIS_PHONE, later(41))
      if (view.name !== 'offer') return
      const { cause, reasons } = view.options[pick] ?? view.options[0]!
      const after = { ...before, claims: [claim(cause, later(41))] }
      expect(viewOf(after, THIS_PHONE, later(41 + wait))).toMatchObject({ name: 'check', cause, reasons, sureness: view.sureness })
    }))
  })

  it('still shows it if another phone\'s results mean it would no longer be the choice', () => {
    const changed = { ...ep, facts: {}, tried: [{ cause: 'noise', result: 'didntHelp', at: START - MINUTE } as Tried] }
    expect(viewOf(changed, THIS_PHONE, later(1))).toMatchObject({
      name: 'check', cause: 'noise', reasons: ['You started this check.'],
    })
  })
})

describe('after "helped"', () => {
  const helped = (stillCalm?: boolean): Tried[] => [{ cause: 'noise', result: 'helped', at: START, stillCalm }]

  it('waits 10 minutes before asking "Still calm?"', () => {
    const ep = episode({ tried: helped() })
    expect(viewOf(ep, THIS_PHONE, later(10) - 1)).toMatchObject({ name: 'calm', causes: ['noise'], askAt: later(10), due: false })
    expect(viewOf(ep, THIS_PHONE, later(10))).toMatchObject({ name: 'calm', due: true })
  })

  it('goes back to searching when they are upset again', () => {
    expect(viewOf(episode({ tried: helped(false) }), THIS_PHONE, later(11)).name).toBe('offer')
  })
})

describe('an episode left open for hours', () => {
  const HOURS_LATER = later(5 * 60)

  it('asks whether it is still the same one, instead of skipping the emergency signs', () => {
    const doing = episode({ claims: [claim('noise', START)] })
    for (const ep of [episode(), doing, episode({ tried: [{ cause: 'noise', result: 'helped', at: START, stillCalm: false }] })]) {
      expect(viewOf(ep, THIS_PHONE, HOURS_LATER)).toEqual({ name: 'stale' })
    }
  })

  it('counts from the last thing that was done, not from the start', () => {
    const tried: Tried[] = [{ cause: 'ear', result: 'didntHelp', at: later(4 * 60) }]
    expect(viewOf(episode({ tried }), THIS_PHONE, HOURS_LATER).name).toBe('offer')
    expect(viewOf(episode({ claims: [claim('ear', later(4 * 60))] }), THIS_PHONE, HOURS_LATER).name).toBe('check')
  })

  it('still asks "Still calm?", and never hides an emergency sign', () => {
    const helped: Tried[] = [{ cause: 'noise', result: 'helped', at: START }]
    expect(viewOf(episode({ tried: helped }), THIS_PHONE, HOURS_LATER).name).toBe('calm')
    expect(viewOf(episode({ redFlags: ['choking'] }), THIS_PHONE, HOURS_LATER).name).toBe('emergency')
  })

  it('carries on once the caregiver has said it is the same one', () => {
    expect(viewOf(episode(), THIS_PHONE, HOURS_LATER, 'episode-1')).toMatchObject({ name: 'offer', getHelp: 'time' })
  })
})

describe('the get-help banner', () => {
  it('comes up at 30 minutes, whether or not a check is under way', () => {
    const doing = episode({ claims: [claim('noise', later(27))] })
    for (const ep of [episode(), doing]) {
      expect(viewOf(ep, THIS_PHONE, later(30) - 1)).toMatchObject({ getHelp: null })
      expect(viewOf(ep, THIS_PHONE, later(30))).toMatchObject({ getHelp: 'time' })
    }
  })
})

it('puts a pain check in the first two, whichever option is picked each time', () => {
  for (const picks of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const tried = picks.reduce<Tried[]>((soFar, pick, i) => {
      const { options } = offerFor(episode({ tried: soFar }), later(i * 5))
      const { cause } = options[pick] ?? options[0]!
      return [...soFar, { cause, result: 'didntHelp', at: later(i * 5 + 3) }]
    }, [])
    expect(tried.some(({ cause }) => CATALOG[cause].group === 'pain')).toBe(true)
  }
})

describe('two phones that each started an episode while offline', () => {
  const mine = episode({
    id: 'mine', facts: { loud: true }, tried: [{ cause: 'noise', result: 'didntHelp', at: later(4) }],
    claims: [{ cause: 'ear', until: later(9), deviceId: THIS_PHONE }],
  })
  const theirs = episode({
    id: 'theirs', startedAt: later(1), facts: { loud: false, sleepHours: 3 }, painSigns: true,
    tried: [{ cause: 'hunger', result: 'helped', at: later(3) }], redFlags: ['breathing'],
  })

  it('are one search, with everything both phones know', () => {
    expect(openSearch([mine, theirs])?.episode).toEqual({
      id: 'theirs', startedAt: START, facts: { loud: true, sleepHours: 3 }, painSigns: true,
      tried: [theirs.tried[0], mine.tried[0]], claims: mine.claims, redFlags: ['breathing'],
    })
  })

  it('show an emergency sign from either one', () => {
    const search = openSearch([{ ...mine, redFlags: ['breathing'] }, { ...theirs, redFlags: [] }])
    expect(viewOf(search!.episode, THIS_PHONE, later(5))).toEqual({ name: 'emergency', flags: ['breathing'] })
  })

  it('still ask about emergency signs when neither phone has', () => {
    expect(openSearch([{ ...mine, redFlags: null }, { ...theirs, redFlags: null }])?.episode.redFlags).toBeNull()
  })

  it('keep the separate records, so each answer can go to the right one', () => {
    expect(openSearch([mine, theirs])?.parts).toEqual([mine, theirs])
  })

  it('stay apart when the older one was left open hours before', () => {
    const old = { ...mine, startedAt: later(-300), tried: [], claims: [] }
    // Named, so it can be closed too. Otherwise it would come back when the newer one ends.
    expect(openSearch([old, theirs])).toEqual({ episode: theirs, parts: [theirs], forgotten: [old] })
  })

  it('never leave out an emergency sign because the other phone started later', () => {
    const old = { ...mine, startedAt: later(-300), tried: [], claims: [], redFlags: ['breathing'] }
    expect(openSearch([old, { ...theirs, redFlags: [] }])?.episode.redFlags).toEqual(['breathing'])
  })

  const flagged = {
    ...mine, redFlags: ['choking', 'breathing'], signs: [{ id: 's1', flag: 'choking', deviceId: THIS_PHONE }, { id: 's2', flag: 'breathing', deviceId: OTHER_PHONE }],
  }

  it.each(['calm', 'mistake'])('stay open after "%s" while a sign nobody has answered is left', (reason) => {
    const search = openSearch([{ ...flagged, answeredSigns: ['s1'], ended: { at: later(5), reason } }])
    expect(viewOf(search!.episode, THIS_PHONE, later(6))).toEqual({ name: 'emergency', flags: ['breathing'] })
  })

  it('are over once every sign was answered', () => {
    const answered = { ...flagged, answeredSigns: ['s1', 's2'], ended: { at: later(5), reason: 'gotHelp' } }
    expect(openSearch([answered])).toBeNull()
  })

  it('leave out episodes that have ended', () => {
    expect(openSearch([{ ...mine, ended: { at: later(5), reason: 'calm' } }, theirs])?.parts).toEqual([theirs])
    expect(openSearch([{ ...mine, ended: { at: later(5), reason: 'calm' } }])).toBeNull()
  })
})

describe('answering the emergency signs', () => {
  const sign = (id: string, deviceId: string) => ({ id, flag: 'choking', deviceId })
  const both = [episode({ signs: [sign('mine', THIS_PHONE), sign('theirs', OTHER_PHONE)] })]

  it('"I picked that by mistake" is only about the ones picked on this phone', () => {
    expect(signsMeant(both, 'mistake', THIS_PHONE)).toEqual(['mine'])
    // Each phone can also have started its own episode.
    const apart = [episode({ signs: [sign('mine', THIS_PHONE)] }), episode({ id: 'b', signs: [sign('theirs', OTHER_PHONE)] })]
    expect(signsMeant(apart, 'mistake', THIS_PHONE)).toEqual(['mine'])
  })

  it('covers the others once none of this phone’s are left, so nobody gets stuck', () => {
    expect(signsMeant([{ ...both[0]!, answeredSigns: ['mine'] }], 'mistake', THIS_PHONE)).toEqual(['theirs'])
  })

  it('"They have help now" is about all of them', () => {
    expect(signsMeant(both, 'gotHelp', THIS_PHONE)).toEqual(['mine', 'theirs'])
  })
})
