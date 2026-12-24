import type { Facts as KnownFacts } from 'engine'
import { useState, type FormEvent } from 'react'
import { factsFrom, UNKNOWN_ANSWERS, type Answers } from '../facts'
import { Screen } from './Screen'

type Choice = [value: string, label: string]

const upTo = (from: number, to: number, label: (n: number) => string): Choice[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [String(from + i), label(from + i)])
const hours = (n: number) => `${n} hour${n === 1 ? '' : 's'}`

const HOURS_AGO: Choice[] = [
  ['0.5', 'Less than an hour ago'], ...upTo(1, 23, (n) => `${hours(n)} ago`), ['24', '24 hours ago or more'],
]
const DAYS_AGO: Choice[] = [
  ['0', 'Today'], ['1', 'Yesterday'], ...upTo(2, 13, (n) => `${n} days ago`), ['14', '14 days ago or more'],
]
const HOURS_SLEPT: Choice[] = [['0.5', 'Less than an hour'], ...upTo(1, 14, hours)]
const YES_NO: Choice[] = [['yes', 'Yes'], ['no', 'No']]

interface Props {
  /** This person's own pain signs, once someone has filled them in. */
  painSigns: string[]
  busy: boolean
  onDone: (facts: KnownFacts, painSigns: boolean) => void
}

/** What the caregiver knows, asked once. Everything can be skipped: "Don't know" changes nothing. */
export function Facts({ painSigns, busy, onDone }: Props) {
  const [answers, setAnswers] = useState(UNKNOWN_ANSWERS)
  const [badTemperature, setBadTemperature] = useState(false)
  const set = (field: keyof Answers) => (value: string) => setAnswers((before) => ({ ...before, [field]: value }))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const known = factsFrom(answers)
    setBadTemperature(known === null)
    if (known) onDone(known.facts, known.painSigns)
    else event.currentTarget.querySelector('input')?.focus()
  }

  return (
    <Screen title="What do you know?">
      <p>Skip anything you’re not sure of.</p>
      <form onSubmit={submit} noValidate>
        <Pick label="Are they showing their own signs of pain?" choices={YES_NO} value={answers.pain} onPick={set('pain')} />
        {painSigns.length > 0 && <p>Their signs of pain: {painSigns.join(', ')}.</p>}
        <Pick label="Last time they ate" choices={HOURS_AGO} value={answers.meal} onPick={set('meal')} />
        <Pick label="Last toilet trip or change" choices={HOURS_AGO} value={answers.toilet} onPick={set('toilet')} />
        <Pick label="Last poop" choices={DAYS_AGO} value={answers.stool} onPick={set('stool')} />
        <Pick label="Sleep last night" choices={HOURS_SLEPT} value={answers.sleep} onPick={set('sleep')} />
        <Pick label="Is it loud where they are?" choices={YES_NO} value={answers.loud} onPick={set('loud')} />
        <label className="field">
          Temperature, if taken
          <input
            type="text" inputMode="decimal" autoComplete="off" placeholder="98.6 or 37"
            value={answers.temperature} onChange={(event) => set('temperature')(event.target.value)}
            aria-invalid={badTemperature} aria-describedby={badTemperature ? 'bad-temperature' : undefined}
          />
        </label>
        {badTemperature && (
          <p id="bad-temperature" role="alert" className="error">
            That doesn’t look like a temperature. Check the number, or clear it.
          </p>
        )}
        <div className="actions">
          <button type="submit" className="main huge" disabled={busy}>Show the next check</button>
        </div>
      </form>
    </Screen>
  )
}

interface PickProps { label: string; choices: Choice[]; value: string; onPick: (value: string) => void }

function Pick({ label, choices, value, onPick }: PickProps) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(event) => onPick(event.target.value)}>
        <option value="">Don’t know</option>
        {choices.map(([choice, text]) => <option key={choice} value={choice}>{text}</option>)}
      </select>
    </label>
  )
}
