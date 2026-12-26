import type { Facts } from 'engine'
import type { Choice } from './screens/Pick'

/** What was typed or picked on the facts screen. An empty string means "don't know". */
export type Answers = Record<'meal' | 'toilet' | 'stool' | 'sleep' | 'temperature' | 'loud' | 'pain', string>
export const UNKNOWN_ANSWERS: Answers = {
  meal: '', toilet: '', stool: '', sleep: '', temperature: '', loud: '', pain: '',
}

/**
 * The answers to tap, and the number each one saves. They split where the engine does (`strengthsOf`), so every whole
 * number has one true answer, and everything an answer can mean counts the same.
 */
export const CHOICES: Record<'meal' | 'toilet' | 'stool' | 'sleep', Choice[]> = {
  meal: [['1', '1 hour or less'], ['2', 'About 2 hours'], ['4', '3 or 4 hours'], ['5', '5 hours or more']],
  toilet: [
    ['0.5', 'Under 1 hour'], ['2', '1 or 2 hours'], ['3', 'About 3 hours'], ['5', '4 to 7 hours'], ['8', '8 hours or more'],
  ],
  stool: [['0', 'Today'], ['1', 'Yesterday'], ['2', '2 days ago'], ['3', '3 days ago or more']],
  sleep: [['4', 'Under 5 hours'], ['6', '5 or 6 hours'], ['8', '7 or 8 hours'], ['9', '9 hours or more']],
}

/** The engine only gets the number, so it would say "about 5 hours ago" to somebody who tapped "5 hours or more". */
const AS_TAPPED: Record<string, string> = {
  'The last meal was about 1 hour ago.': 'The last meal was 1 hour ago or less.',
  'The last meal was about 4 hours ago.': 'The last meal was 3 or 4 hours ago.',
  'The last meal was about 5 hours ago.': 'The last meal was 5 hours ago or more.',
  'The last toilet trip or change was about 5 hours ago.': 'The last toilet trip or change was 4 to 7 hours ago.',
  'The last toilet trip or change was about 8 hours ago.': 'The last toilet trip or change was 8 hours ago or more.',
  'No stool logged for 3 days.': 'No stool logged for 3 days or more.',
  'They slept about 4 hours.': 'They slept less than 5 hours.',
  'They slept about 6 hours.': 'They slept 5 or 6 hours.',
}
/** A reason from the engine, as true as what was tapped. */
export const asTapped = (reason: string): string => AS_TAPPED[reason] ?? reason

export const hasAnswers = (answers: Answers): boolean => Object.values(answers).some((answer) => answer !== '')

/** In °C. Reads °F too, because the two ranges don't overlap. undefined = left empty, null = can't be right. */
export function readTemperature(typed: string): number | undefined | null {
  const text = typed.trim().replace(',', '.')
  if (text === '') return undefined
  const value = /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN
  if (value >= 30 && value <= 45) return value
  if (value >= 86 && value <= 113) return (value - 32) / 1.8
  return null
}

/** Unknown answers are left out, never saved as "no" or 0. null if the temperature can't be right. */
export function factsFrom(answers: Answers): { facts: Facts; painSigns: boolean } | null {
  const feverC = readTemperature(answers.temperature)
  if (feverC === null) return null
  const { meal, toilet, stool, sleep, loud, pain } = answers
  return {
    facts: {
      ...(meal && { hoursSinceMeal: Number(meal) }),
      ...(toilet && { hoursSinceToilet: Number(toilet) }),
      ...(stool && { daysSinceStool: Number(stool) }),
      ...(sleep && { sleepHours: Number(sleep) }),
      ...(feverC !== undefined && { feverC }),
      ...(loud && { loud: loud === 'yes' }),
    },
    painSigns: pain === 'yes',
  }
}
