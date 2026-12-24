import type { Change, Daily } from 'engine'
import { dayOf } from '../days'
import type { NewEvent } from '../db'
import { HOURS_SLEPT, Pick } from './Pick'

const QUESTIONS = [
  ['ate', 'Have they eaten today?'],
  ['drank', 'Have they had a drink today?'],
  ['stool', 'Have they pooped today?'],
  ['same', 'Are they their usual self today?'],
] as const

interface Props {
  daily: Daily[]
  changes: Change[]
  now: number
  onLog: (event: NewEvent) => void
}

/** The 10-second daily check. A question nobody taps stays unknown. It never becomes "no". */
export function Today({ daily, changes, now, onLog }: Props) {
  const date = dayOf(now)
  const today: Partial<Daily> = daily.find((day) => day.date === date) ?? {}
  return (
    <>
      <section>
        <h2>Today</h2>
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
      </section>
      {/* Below the questions, so a new change can't push another button under the finger. */}
      <div role="status">
        {changes.length > 0 && (
          <section className="option">
            <h2>Something is different</h2>
            <ul>{changes.map(({ signal, text }) => <li key={signal}>{text}</li>)}</ul>
            <p>If you are worried, get medical help.</p>
          </section>
        )}
      </div>
    </>
  )
}
