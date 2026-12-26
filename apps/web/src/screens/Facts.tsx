import type { Facts as KnownFacts } from 'engine'
import { useRef, useState, type FormEvent } from 'react'
import { CHOICES, factsFrom, type Answers } from '../facts'
import { Choose } from './Choose'
import { YES_NO } from './Pick'
import { Screen } from './Screen'

/** Asked under Add more. */
const LESS_COMMON = ['toilet', 'sleep', 'loud', 'temperature'] as const

interface Props {
  /** This person's own pain signs, once someone has filled them in. */
  painSigns: string[]
  /** Kept by the caller, so they are still here after Get help. */
  answers: Answers
  onChange: (field: keyof Answers, value: string) => void
  busy: boolean
  onDone: (facts: KnownFacts, painSigns: boolean) => void
  onGetHelp: () => void
}

/** What the caregiver knows, asked once. Everything can be skipped: nothing picked means unknown, never "no". */
export function Facts({ painSigns, answers, onChange, busy, onDone, onGetHelp }: Props) {
  const [badTemperature, setBadTemperature] = useState(false)
  /** After Get help, what was picked in there must not be out of sight. */
  const [startsOpen] = useState(() => LESS_COMMON.some((field) => answers[field] !== ''))
  const more = useRef<HTMLDetailsElement>(null)
  const temperature = useRef<HTMLInputElement>(null)
  const set = (field: keyof Answers) => (value: string) => onChange(field, value)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const known = factsFrom(answers)
    setBadTemperature(known === null)
    if (known) return onDone(known.facts, known.painSigns)
    if (more.current) more.current.open = true
    temperature.current?.focus()
  }

  return (
    <Screen title="What do you know?" note="Skip anything you’re not sure of." onGetHelp={onGetHelp}>
      <form onSubmit={submit} noValidate>
        <Choose
          question="Are they showing their own signs of pain?" choices={YES_NO} value={answers.pain} onPick={set('pain')}
          hint={painSigns.length > 0 ? `Their signs of pain: ${painSigns.join(', ')}.` : undefined}
        />
        <Choose question="Last time they ate" choices={CHOICES.meal} value={answers.meal} onPick={set('meal')} />
        <Choose question="Last poop" choices={CHOICES.stool} value={answers.stool} onPick={set('stool')} />
        <p className="quiet">Tap an answer again to take it back.</p>
        <details ref={more} className="more" open={startsOpen}>
          <summary>Add more</summary>
          <Choose question="Last toilet trip or change" choices={CHOICES.toilet} value={answers.toilet} onPick={set('toilet')} />
          <Choose question="Sleep last night" choices={CHOICES.sleep} value={answers.sleep} onPick={set('sleep')} />
          <Choose question="Is it loud where they are?" choices={YES_NO} value={answers.loud} onPick={set('loud')} />
          <label className="field">
            Temperature, if taken
            <input
              ref={temperature} type="text" inputMode="decimal" autoComplete="off" placeholder="98.6 or 37"
              value={answers.temperature} onChange={(event) => set('temperature')(event.target.value)}
              aria-invalid={badTemperature} aria-describedby={badTemperature ? 'bad-temperature' : undefined}
            />
          </label>
          {badTemperature && (
            <p id="bad-temperature" role="alert" className="error">
              That doesn’t look like a temperature. Check the number, or clear it.
            </p>
          )}
        </details>
        <div className="actions">
          <button type="submit" className="main" disabled={busy}>Show the first check</button>
        </div>
      </form>
    </Screen>
  )
}
