import type { Daily } from 'engine'
import type { State } from 'log'
import { useMemo } from 'react'
import { changesNow, dayOf } from '../days'
import type { NewEvent } from '../db'
import { Different } from './Different'
import { HOURS_SLEPT, Pick } from './Pick'
import { Screen } from './Screen'

export const TODAY = 'Today’s log'

const QUESTIONS = [
  ['ate', 'Have they eaten today?'],
  ['drank', 'Have they had a drink today?'],
  ['stool', 'Have they pooped today?'],
  ['same', 'Are they their usual self today?'],
] as const
const SIGNALS = [...QUESTIONS.map(([signal]) => signal), 'sleepHours'] as const

const loggedOn = (daily: readonly Daily[], date: string): Partial<Daily> => daily.find((day) => day.date === date) ?? {}

/** As in "2 of 5 answered". */
export function answeredToday(daily: readonly Daily[], now: number): string {
  const today = loggedOn(daily, dayOf(now))
  return `${SIGNALS.filter((signal) => today[signal] !== undefined).length} of ${SIGNALS.length} answered`
}

interface Props {
  state: State
  now: number
  onLog: (event: NewEvent) => void
  onBack: () => void
  onGetHelp: () => void
}

/** The 10-second daily check. A question nobody taps stays unknown. It never becomes "no". */
export function Today({ state, now, onLog, onBack, onGetHelp }: Props) {
  const date = dayOf(now)
  const today = loggedOn(state.daily, date)
  // Looks at every day that was logged, so only do it again after a new event or a new day.
  const changes = useMemo(() => changesNow(state, now), [state, date])
  return (
    <Screen
      title={TODAY} onGetHelp={onGetHelp}
      actions={<button type="button" className="main" onClick={onBack}>Done</button>}
    >
      <p>Skip anything you’re not sure of. Tap No at the end of the day, if it didn’t happen. Tap an answer again to take it back.</p>
      {QUESTIONS.map(([signal, question]) => (
        <div key={signal} className="field" role="group" aria-label={question}>
          <span aria-hidden="true">{question}</span>
          <div className="answers">
            {[true, false].map((value) => (
              <button
                key={String(value)} type="button" className="choice" aria-pressed={today[signal] === value}
                onClick={() => onLog({ type: 'dailyLogged', data: { date, signal, value: today[signal] === value ? null : value } })}
              >
                {value ? 'Yes' : 'No'}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Pick
        label="How long did they sleep last night?" choices={HOURS_SLEPT} unknown="Not logged"
        value={today.sleepHours?.toString() ?? ''}
        onPick={(value) => onLog({ type: 'dailyLogged', data: { date, signal: 'sleepHours', value: value === '' ? null : Number(value) } })}
      />
      {/* Below the questions, so a new change can't push another button under the finger. */}
      <Different changes={changes} />
    </Screen>
  )
}
