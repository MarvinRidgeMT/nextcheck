import { CATALOG, PAIN_SIGNS_STRENGTH, strengthsOf } from './catalog'
import type { CauseId, Facts } from './types'

export interface Context {
  /** The pain guard, not the odds, made this the choice. */
  painGuard: boolean
  /** This check was already completed in this episode. */
  secondLook: boolean
  /** This person's own signs of pain are showing. */
  painSigns: boolean
}

const MAX_FACTS = 2

/** Why this check: a note if a rule or an earlier look matters, then the facts that raised the cause most. */
export function explain(cause: CauseId, facts: Facts, { painGuard, secondLook, painSigns }: Context): string[] {
  const signsCount = painSigns && CATALOG[cause].group === 'pain'
  const supporting = [
    ...Object.entries(strengthsOf(facts))
      .map(([fact, strengths]) => ({ text: () => sentence(fact as keyof Facts, facts), strength: strengths[cause] ?? 1 })),
    ...(signsCount ? [{ text: () => 'Their signs of pain are showing.', strength: PAIN_SIGNS_STRENGTH }] : []),
  ]
    .filter(({ strength }) => strength > 1)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, MAX_FACTS)
    .map(({ text }) => text())
  const reasons = [
    ...(painGuard ? ['A pain check always comes early.'] : []),
    ...(secondLook ? ['It was tried before. It can take more than one try.'] : []),
    ...supporting,
  ]
  return reasons.length ? reasons : ['Nothing you entered points to this one. It’s our next best guess.']
}

function sentence(fact: keyof Facts, facts: Facts): string {
  switch (fact) {
    case 'hoursSinceMeal': return `The last meal was ${ago(facts.hoursSinceMeal!)}.`
    case 'hoursSinceToilet': return `The last toilet trip or change was ${ago(facts.hoursSinceToilet!)}.`
    case 'daysSinceStool': return `No stool logged for ${count(Math.floor(facts.daysSinceStool!), 'day')}.`
    case 'sleepHours': return `They slept ${facts.sleepHours! < 1 ? 'less than an hour' : `about ${count(facts.sleepHours!, 'hour')}`}.`
    case 'feverC': return `Their temperature was ${facts.feverC!.toFixed(1)} °C (${(facts.feverC! * 1.8 + 32).toFixed(1)} °F).`
    case 'loud': return 'It is loud where they are.'
  }
}

const ago = (hours: number) => (hours < 1 ? 'less than an hour ago' : `about ${count(hours, 'hour')} ago`)

function count(value: number, unit: string): string {
  const whole = Math.round(value)
  return `${whole} ${unit}${whole === 1 ? '' : 's'}`
}
