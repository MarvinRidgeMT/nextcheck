import type { EventData } from 'log'
import { dayText } from '../days'
import type { FollowUp } from '../questions'

export type Answer = EventData<'questionAnswered'>['answer']
interface Props { items: FollowUp[]; busy: boolean; onAnswer: (ids: string[], answer: Answer) => void }

/** A record alone doesn't change care, so the app comes back to ask. */
export function FollowUps({ items, busy, onAnswer }: Props) {
  return items.map(({ ids, text, raisedAt, isWaiting }) => (
    <section key={ids[0]} className="option screen-only" aria-label="Did anyone act on this?">
      <h2>Did anyone act on this?</h2>
      <p>{text}</p>
      <p className="quiet">You asked on {dayText(raisedAt)}.</p>
      <div className="answers">
        <button type="button" disabled={busy} onClick={() => onAnswer(ids, 'yes')}>Yes</button>
        <button type="button" disabled={busy} onClick={() => onAnswer(ids, 'no')}>No</button>
        <button type="button" className="choice" aria-pressed={isWaiting} disabled={busy} onClick={() => onAnswer(ids, 'waiting')}>Still waiting</button>
      </div>
    </section>
  ))
}
