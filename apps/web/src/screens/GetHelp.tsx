import type { State } from 'log'
import { SIGNS } from '../words'
import { Screen } from './Screen'

const POISON_CONTROL = '1-800-222-1222'
/** A phone number somewhere in what the family typed, such as "Mum +1 555-010-0199". */
const PHONE = /\+?\d[\d\s().-]{5,}\d/

interface Props {
  profile: State['profile']
  /** Emergency signs that were picked. Empty when Get help was opened from a check. */
  flags: string[]
  /** None of them were picked on this phone. */
  fromOthers?: boolean
  /** Checks have been tried, so starting over loses something. */
  hasTried?: boolean
  busy: boolean
  /** What the way back says. */
  back?: string
  onBack: () => void
  onSigns: () => void
  onEnd: (outcome: 'gotHelp' | 'mistake') => void
}

export function GetHelp({ profile: { plan, phones = [] }, flags, fromOthers, hasTried, busy, back = 'Back to the checks', onBack, onSigns, onEnd }: Props) {
  const signs = SIGNS.filter((sign) => flags.includes(sign.id))
  const isEmergency = flags.length > 0
  // A sign added in a newer version isn't in our list, so treat it as the most urgent kind.
  const canGo = isEmergency && signs.length === flags.length && signs.every((sign) => sign.action === 'go')

  return (
    <Screen title="Get help" isAlert>
      {isEmergency ? (
        <section className="banner">
          <p className="lead"><strong>{canGo ? 'Go to the emergency room, or call 911.' : 'Call 911 now.'}</strong></p>
          {signs.length > 0 && <ul>{signs.map(({ id, text }) => <li key={id}>{text}</li>)}</ul>}
          {fromOthers && <p role="status">This was picked on another phone. Go and check on them, or call the person there.</p>}
        </section>
      ) : (
        <p className="lead">If you are worried, don’t wait.</p>
      )}
      <a className="call" href="tel:911">Call 911</a>
      <p className="quiet">Outside the US, call your local emergency number.</p>
      {flags.includes('poison') && (
        <a className="call second" href={`tel:${POISON_CONTROL.replaceAll('-', '')}`}>
          Call Poison Control <span className="number">{POISON_CONTROL}</span>
        </a>
      )}

      <section>
        <h2>The family’s plan</h2>
        <p className="plan">{plan || 'No family plan is saved on this phone yet.'}</p>
        {phones.map((entry) => <PhoneEntry key={entry} entry={entry} isHelp />)}
      </section>

      {isEmergency ? (
        <>
          <button type="button" disabled={busy} onClick={() => onEnd('gotHelp')}>They have help now</button>
          {hasTried && <p className="quiet">If {fromOthers ? 'it was' : 'you'} picked{fromOthers ? '' : ' that'} by mistake, going back starts the search over.</p>}
          <button type="button" className="plain" disabled={busy} onClick={() => onEnd('mistake')}>
            {fromOthers ? 'It was picked by mistake' : 'I picked that by mistake'}
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={onSigns}>Check the emergency signs again</button>
          <button type="button" onClick={onBack}>{back}</button>
        </>
      )}
    </Screen>
  )
}

/** A call button if there is a number in it. Outlined, because 911 is the main one on Get help, and red only there. */
export function PhoneEntry({ entry, isHelp = false }: { entry: string; isHelp?: boolean }) {
  const number = PHONE.exec(entry)?.[0].replace(/[^\d+]/g, '')
  return number ? <a className={isHelp ? 'call second' : 'call family'} href={`tel:${number}`}>Call {entry}</a> : <p>{entry}</p>
}
