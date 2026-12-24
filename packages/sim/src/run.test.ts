import { describe, expect, it } from 'vitest'
import { playAll, playOne, runSim, toRows, type Row } from './run'
import type { Searcher } from './caregivers'
import type { Person } from './world'

const OPTS = { episodes: 150, wrongness: 0.4, seed: 99 }
const only = (rows: Row[], searcher: Row['searcher']) => rows.find((row) => row.searcher === searcher)!

describe('one episode', () => {
  const someone: Person = {
    cause: 'ear', facts: {}, painSigns: false, clues: [null, null], finds: (cause, look) => cause === 'ear' && look === 2,
  }
  // ear takes 4 minutes, hunger 5
  const inOrder: Searcher = (tried) => ({ check: (['ear', 'hunger', 'ear'] as const)[tried.length] ?? 'hunger', getHelp: false })

  it('is fixed when the check that works is finished, on whichever look that is', () => {
    expect(playOne(someone, inOrder)).toEqual({ fixedAt: 13, helpAt: null })
  })

  it('does not count a fix that comes after an hour', () => {
    expect(playOne({ ...someone, finds: (_, look) => look === 20 }, () => ({ check: 'ear', getHelp: false })).fixedAt).toBeNull()
  })

  it('gets help when the searcher says so, or at 30 minutes in the middle of a check', () => {
    const says = (from: number): Searcher => (_, minute) => ({ check: 'tired', getHelp: minute >= from })
    expect(playOne(someone, says(15)).helpAt).toBe(15)
    // Tired takes 15 minutes, so the app is asked at 0, 15, 30 and 45.
    expect(playOne(someone, says(30)).helpAt).toBe(30)
    // 4 minutes each: asked at 28 and 32, but the banner comes up on the clock.
    expect(playOne(someone, (_, minute) => ({ check: 'injury', getHelp: minute >= 30 })).helpAt).toBe(30)
  })
})

describe('runSim', () => {
  const rows = runSim(OPTS)

  it('gives identical rows for the same seed', () => {
    expect(runSim(OPTS)).toEqual(rows)
  })

  it('gives different rows for another seed', () => {
    expect(runSim({ ...OPTS, seed: 98 })).not.toEqual(rows)
  })

  it('gives the same rows when the episodes are split up and joined again', () => {
    expect(toRows(OPTS, [...playAll(OPTS, 0, 60), ...playAll(OPTS, 60, 150)])).toEqual(rows)
  })

  it('changes only the app when its beliefs are more wrong', () => {
    const worse = runSim({ ...OPTS, wrongness: 0.8 })
    for (const searcher of ['oneCaregiver', 'twoCaregivers'] as const) {
      expect(only(worse, searcher)).toEqual(only(rows, searcher))
      expect(only(rows, searcher).wrongness).toBeNull()
    }
    expect({ ...only(worse, 'app'), wrongness: 0.4 }).not.toEqual(only(rows, 'app'))
  })

  it('counts fixes out of every episode, including the ones nobody can fix', () => {
    for (const row of rows) {
      expect(row.episodes).toBe(150)
      expect(row.fixedBy15).toBeLessThanOrEqual(row.fixedBy30)
      expect(row.fixedBy30).toBeLessThanOrEqual(row.fixedBy60)
      expect(row.fixedBy60).toBeLessThanOrEqual(1 - row.unlistedEpisodes / row.episodes)
      expect(row.painEpisodes).toBeGreaterThan(0)
    }
  })

  it('reports time to get help for the app only, never later than 30 minutes', () => {
    expect(only(rows, 'app').minutesToGetHelp).toBeLessThanOrEqual(30)
    expect(only(rows, 'app').minutesToGetHelp).toBeGreaterThan(0)
    expect(only(rows, 'oneCaregiver').minutesToGetHelp).toBeNull()
  })
})
