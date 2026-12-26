import type { Facts } from 'engine'

/** What was typed or picked on the facts screen. An empty string means "don't know". */
export type Answers = Record<'meal' | 'toilet' | 'stool' | 'sleep' | 'temperature' | 'loud' | 'pain', string>
export const UNKNOWN_ANSWERS: Answers = {
  meal: '', toilet: '', stool: '', sleep: '', temperature: '', loud: '', pain: '',
}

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
