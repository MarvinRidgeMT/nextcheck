import { ChevronRight } from 'lucide-react'
import { SIGNS, SIGNS_SOURCE, type Sign } from '../words'
import { Screen } from './Screen'

interface Props {
  busy: boolean
  /** The sign that was picked, or 'none'. */
  onAnswer: (flag: string) => void
  onCancel?: (() => void) | undefined
  onGetHelp: () => void
}

export function RedFlags({ busy, onAnswer, onCancel, onGetHelp }: Props) {
  const bar = (
    <div className="call-bar">
      <p>{SIGNS.length} signs. Scroll to see them all.</p>
      <a className="call" href="tel:911">Call 911</a>
    </div>
  )
  return (
    <Screen title="First, is any of this happening?" isAlert onGetHelp={onGetHelp} actions={bar}>
      <p>Tap the first one you see.</p>
      <SignList title="Call 911 for these" action="call" busy={busy} onAnswer={onAnswer} />
      <SignList title="Emergency room, or call 911" action="go" busy={busy} onAnswer={onAnswer} />
      <button type="button" className="huge" disabled={busy} onClick={() => onAnswer('none')}>None of these</button>
      <p className="quiet">
        NextCheck is for children only, for now. Adults come later, because their warning signs can be different. For an
        adult, don’t rely on this list: if you are worried, call 911 or your local emergency number.
      </p>
      <a href={SIGNS_SOURCE} target="_blank" rel="noreferrer">Our wording, based on this MedlinePlus page</a>
      {onCancel && <button type="button" className="plain" onClick={onCancel}>Go back</button>}
    </Screen>
  )
}

interface ListProps extends Pick<Props, 'busy' | 'onAnswer'> { title: string; action: Sign['action'] }

function SignList({ title, action, busy, onAnswer }: ListProps) {
  return (
    <section>
      <h2>{title}</h2>
      <ul className="signs">
        {SIGNS.filter((sign) => sign.action === action).map(({ id, text }) => (
          <li key={id}><button type="button" disabled={busy} onClick={() => onAnswer(id)}>{text}<ChevronRight /></button></li>
        ))}
      </ul>
    </section>
  )
}
