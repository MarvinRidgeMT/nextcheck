import type { CauseId, Facts, Odds } from './types'

// OUR ASSUMPTIONS, not patient data. Every number in this file is a guess we made so the search
// has somewhere to start. None of them comes from a study, and the app must say so.

export interface CheckInfo {
  group: 'pain' | 'need' | 'surroundings'
  /** Minutes the check takes. */
  minutes: number
  /** Chance that the check finds and fixes the problem when this is the cause. */
  finds: number
}
export type Catalog = Readonly<Record<CauseId, Readonly<CheckInfo>>>

export const CATALOG: Catalog = {
  ear: { group: 'pain', minutes: 4, finds: 0.5 },
  teeth: { group: 'pain', minutes: 3, finds: 0.5 },
  constipation: { group: 'pain', minutes: 5, finds: 0.4 },
  reflux: { group: 'pain', minutes: 5, finds: 0.5 },
  injury: { group: 'pain', minutes: 4, finds: 0.7 },
  fever: { group: 'pain', minutes: 3, finds: 0.8 },
  urinary: { group: 'pain', minutes: 5, finds: 0.4 },
  hunger: { group: 'need', minutes: 5, finds: 0.85 },
  toilet: { group: 'need', minutes: 4, finds: 0.9 },
  tired: { group: 'need', minutes: 15, finds: 0.6 },
  wants: { group: 'need', minutes: 4, finds: 0.5 },
  temperature: { group: 'surroundings', minutes: 2, finds: 0.8 },
  noise: { group: 'surroundings', minutes: 3, finds: 0.8 },
}

export const CAUSES = Object.keys(CATALOG) as CauseId[]

/** Odds for someone we know nothing about. `personalPrior` (Task 6) moves these towards one person's history. */
export const DEFAULT_PRIOR: Readonly<Odds> = {
  ear: 0.07, teeth: 0.06, constipation: 0.1, reflux: 0.05, injury: 0.05, fever: 0.05, urinary: 0.04,
  hunger: 0.11, toilet: 0.09, tired: 0.08, wants: 0.07,
  temperature: 0.04, noise: 0.04,
  other: 0.15,
}

/** How strongly a known fact supports each cause: above 1 raises it, below 1 lowers it, not listed changes nothing. */
export type Strengths = Partial<Record<CauseId, number>>

export function strengthsOf(facts: Facts): Partial<Record<keyof Facts, Strengths>> {
  const { loud } = facts
  const meal = reading(facts.hoursSinceMeal, 0, Infinity)
  const toilet = reading(facts.hoursSinceToilet, 0, Infinity)
  const stool = reading(facts.daysSinceStool, 0, Infinity)
  const sleep = reading(facts.sleepHours, 0, 24)
  const fever = reading(facts.feverC, 30, 45)
  return {
    ...(meal !== undefined && { hoursSinceMeal: {
      hunger: meal >= 5 ? 5 : meal >= 3 ? 2.5 : meal < 1.5 ? 1 / 4 : 1,
      reflux: meal < 1.5 ? 2 : 1,
    } }),
    ...(toilet !== undefined && { hoursSinceToilet: {
      toilet: toilet >= 4 ? 4 : toilet >= 2.5 ? 2 : toilet < 1 ? 1 / 3 : 1,
      urinary: toilet >= 8 ? 3 : 1,
    } }),
    ...(stool !== undefined && { daysSinceStool: {
      constipation: stool >= 3 ? 5 : stool >= 2 ? 2 : stool < 1 ? 1 / 3 : 1,
    } }),
    ...(sleep !== undefined && { sleepHours: {
      tired: sleep < 5 ? 4 : sleep < 7 ? 2 : sleep >= 9 ? 1 / 2 : 1,
    } }),
    ...(fever !== undefined && { feverC: {
      fever: fever >= 38 ? 6 : fever < 37.5 ? 1 / 4 : 1,
      ear: fever >= 38 ? 2 : 1,
      urinary: fever >= 38 ? 2 : 1,
    } }),
    ...(loud !== undefined && { loud: { noise: loud ? 5 : 1 / 3 } }),
  }
}

/** How strongly this person's own pain signs support every pain cause. Softened like the facts, it makes them 3 times as likely. */
export const PAIN_SIGNS_STRENGTH = 4.8

/** A reading that can't be real (a typo, or Fahrenheit in a Celsius box) counts as unknown. */
function reading(value: number | undefined, min: number, max: number): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= min && value <= max ? value : undefined
}
