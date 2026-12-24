import type { CauseId, Daily } from 'engine'
import type { State } from 'log'
import type { NewEvent } from './db'

type Profile = State['profile']
const TEXTS = ['name', 'plan'] as const
const LISTS = ['happy', 'upset', 'pain', 'helps', 'phones'] as const
const HABITS = ['ate', 'drank', 'stool'] as const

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
    .map((field): NewEvent => ({ type: 'profileSet', data: { field, value: linesOf(draft[field]) } }))
  const causes: NewEvent[] = draft.pastCauses.join() === before.pastCauses.join() ? []
    : [{ type: 'profileSet', data: { field: 'pastCauses', value: draft.pastCauses } }]
  return [...texts, ...lists, ...causes, ...changedUsual(draft, before, current.usual, today)]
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
