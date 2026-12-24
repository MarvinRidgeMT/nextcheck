import { CAUSES, type CauseId, type Daily } from 'engine'
import type { State } from 'log'
import type { NewEvent } from './db'

type Profile = State['profile']
const TEXTS = ['name', 'plan'] as const
const LISTS = ['happy', 'upset', 'pain', 'helps', 'phones'] as const
const HABITS = ['ate', 'drank', 'stool'] as const

/** A whole sentence in the name box would push everything else off the page. */
export const LONGEST_NAME = 40
export const shortName = ({ name = '' }: Profile): string =>
  (name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME).trimEnd()}…` : name)

/** The form, as typed. Lists are one thing per line. An empty string means nobody has answered. */
export type Draft = Record<typeof TEXTS[number] | typeof LISTS[number] | typeof HABITS[number] | 'sleep', string>
  & { pastCauses: CauseId[] }

export function draftOf(profile: Profile): Draft {
  const { name = '', plan = '', pastCauses = [], usual } = profile
  const list = (field: typeof LISTS[number]) => (profile[field] ?? []).join('\n')
  const habit = (field: typeof HABITS[number]) => (usual?.[field] === undefined ? '' : usual[field] ? 'yes' : 'no')
  return {
    name, plan, pastCauses,
    happy: list('happy'), upset: list('upset'), pain: list('pain'), helps: list('helps'), phones: list('phones'),
    ate: habit('ate'), drank: habit('drank'), stool: habit('stool'), sleep: usual?.sleepHours?.toString() ?? '',
  }
}

/**
 * The events that save this form. Only what changed since `before`, because the newest answer for a field wins:
 * saving the rest too would undo what another phone filled in meanwhile.
 */
export function changedFields(draft: Draft, before: Draft, current: Profile, today: string): NewEvent[] {
  const texts = TEXTS.filter((field) => draft[field].trim() !== before[field].trim())
    .map((field): NewEvent => ({ type: 'profileSet', data: { field, value: draft[field].trim() } }))
  const lists = LISTS.filter((field) => linesOf(draft[field]).join('\n') !== linesOf(before[field]).join('\n'))
    .map((field): NewEvent => (
      { type: 'profileSet', data: { field, value: merge(linesOf(draft[field]), linesOf(before[field]), current[field]) } }
    ))
  const pastCauses = merge(draft.pastCauses, before.pastCauses, current.pastCauses)
  const causes: NewEvent[] = draft.pastCauses.join() === before.pastCauses.join() ? []
    : [{ type: 'profileSet', data: { field: 'pastCauses', value: CAUSES.filter((cause) => pastCauses.includes(cause)) } }]
  return [...texts, ...lists, ...causes, ...changedUsual(draft, before, current.usual, today)]
}

/** What was typed here, in that order, then what other phones added. Leaves out what they removed. */
function merge<T>(draft: T[], before: T[], current: T[] = []): T[] {
  return [
    ...draft.filter((one) => !before.includes(one) || current.includes(one)),
    ...current.filter((one) => !before.includes(one) && !draft.includes(one)),
  ]
}

/** A usual day is saved as one field, so start from the newest one and change only what was answered here. */
function changedUsual(draft: Draft, before: Draft, current: Daily | undefined, today: string): NewEvent[] {
  const answers: Partial<Daily>[] = [
    ...HABITS.filter((field) => draft[field] !== before[field])
      .map((field) => ({ [field]: draft[field] === '' ? undefined : draft[field] === 'yes' })),
    ...(draft.sleep === before.sleep ? [] : [{ sleepHours: draft.sleep === '' ? undefined : Number(draft.sleep) }]),
  ]
  if (answers.length === 0) return []
  const merged = Object.entries(Object.assign({}, current, ...answers) as Partial<Daily>)
  const known = Object.fromEntries(merged.filter(([, value]) => value !== undefined))
  return [{ type: 'profileSet', data: { field: 'usual', value: { ...known, date: today } } }]
}

const linesOf = (text: string): string[] => [...new Set(text.split('\n').map((line) => line.trim()).filter(Boolean))]

/** What was typed in the form and isn't finished yet, and what each of those fields said before. */
export interface Edits { typed: Partial<Draft>; base: Partial<Draft> }
export const NO_EDITS: Edits = { typed: {}, base: {} }

/**
 * After `saved` is in the record. A finished field is let go, so it follows the record again and shows what other
 * phones add. One that is still being typed in stays exactly as typed.
 */
export function settle({ typed, base }: Edits, saved: Partial<Draft>, isFinished: boolean): Edits {
  const letGo = (field: string) => isFinished && typed[field as keyof Draft] === saved[field as keyof Draft]
  const keep = (part: Partial<Draft>) => Object.fromEntries(Object.entries(part).filter(([field]) => !letGo(field)))
  return { typed: keep(typed), base: keep({ ...base, ...saved }) }
}
