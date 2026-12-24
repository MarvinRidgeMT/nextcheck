// Helpers for tests only. Everyone and everything here is made up.
import type { EpisodeRecord, State } from 'log'

export const THIS_PHONE = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
export const OTHER_PHONE = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'
export const MINUTE = 60_000
/** 9:00 on Dec 24, 2026 (UTC). */
export const START = Date.UTC(2026, 11, 24, 9)
export const later = (minutes: number) => START + minutes * MINUTE

/** An open episode where the emergency signs were asked and none were showing. */
export function episode(rest: Partial<EpisodeRecord> = {}): EpisodeRecord {
  return {
    id: 'episode-1', startedAt: START, facts: {}, painSigns: false, tried: [], claims: [], redFlags: [], ...rest,
  }
}

export const DAY = 24 * 60 * MINUTE

export function stateWith(rest: Partial<State> = {}): State {
  return { profile: {}, daily: [], episodes: [], openEpisode: null, questions: [], lastClock: '', ignored: [], ...rest }
}
