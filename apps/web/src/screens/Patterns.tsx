import { ENOUGH_UPSETS, SPELL_DAYS } from 'engine'
import type { State } from 'log'
import { dayText } from '../days'
import { usePatterns, type Found } from '../usePatterns'
import { Screen } from './Screen'

interface Props { state: State; now: number; onBack: () => void; onGetHelp: () => void }

/** What often comes before an upset, if anything stands out. Most of the time the answer is "not enough data yet". */
export function Patterns({ state, now, onBack, onGetHelp }: Props) {
  const { found, counted, suspects, actedOn } = usePatterns(state, now)
  return (
    <Screen
      title="Patterns" onGetHelp={onGetHelp}
      actions={<button type="button" className="main" onClick={onBack}>Back</button>}
    >
      <p>Does something often come before an upset? The app compares upset days with calm days near them.</p>
      <PatternResult found={found} counted={counted} />
      <section>
        <h2>What it looks for</h2>
        <ul>
          {suspects.map(({ id, text }) => {
            const acted = actedOn.find((one) => one.id === id)
            return <li key={id}>{text}{acted && `. Somebody acted on this, so it only counts days after ${dayText(acted.at)}`}</li>
          })}
          {!suspects.some(({ id }) => id === 'shortNight') && <li>a short night, once somebody logs their sleep</li>}
        </ul>
        <p>It needs the taps under Today. A day only counts as calm if somebody tapped Yes for “Are they their usual self today?” Missing taps are never read as “no”. What happened right after another upset isn’t compared, because that upset may be the reason.</p>
      </section>
    </Screen>
  )
}

/** Also shown in the Lab, with made-up records. */
export function PatternResult({ found, counted }: { found: Found; counted: number }) {
  return <div role="status"><Result found={found} counted={counted} /></div>
}

function Result({ found, counted }: { found: Found; counted: number }) {
  if (found === 'looking') return <p className="lead">Looking…</p>
  if (found === 'failed') return <p className="lead">This phone couldn’t look for patterns. Close the app, open it and try again.</p>
  if (found === 'notEnough') {
    return (
      <section className="option">
        <p className="lead">Not enough data yet.</p>
        <p>It needs at least {ENOUGH_UPSETS} upset days, {SPELL_DAYS} days or more apart. So far: {counted}.</p>
        {counted >= ENOUGH_UPSETS && <p>There are enough upsets, but not enough calm days or daily taps near them to compare with.</p>}
      </section>
    )
  }
  if (found.length === 0) {
    return (
      <section className="option">
        <p className="lead">No link stands out.</p>
        <p>That doesn’t mean there is none. The app can miss a link, even a strong one. It also can’t compare something with too few taps, or something it doesn’t look for.</p>
      </section>
    )
  }
  return (
    <section className="option">
      <h2>Worth asking about</h2>
      {found.map(({ suspect, text }) => <p key={suspect} className="lead">{text}</p>)}
      <p>This is not proof, and it doesn’t show why they get upset. A link like this can also turn up by chance.</p>
    </section>
  )
}
