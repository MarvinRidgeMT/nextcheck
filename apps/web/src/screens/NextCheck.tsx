import type { CauseId, Result, Sureness, Tried } from 'engine'
import { useState } from 'react'
import type { Doing, NothingLeft, Offer, Option } from '../search'
import { CHECKS } from '../words'
import { HelpBanner } from './HelpBanner'
import { Screen } from './Screen'
import { Sharing } from './Sharing'

const HOW_SURE: Record<Sureness, string> = { best: 'Best next step', good: 'Good next step', close: 'Close call' }

interface Props {
  view: Offer | Doing | NothingLeft
  tried: Tried[]
  now: number
  busy: boolean
  onStart: (cause: CauseId) => void
  onResult: (cause: CauseId, result: Result) => void
  onStop: () => void
  onGetHelp: () => void
  onNormal: () => void
  onInvite: () => void
}

export function NextCheck({ view, tried, now, busy, onStart, onResult, onStop, onGetHelp, onNormal, onInvite }: Props) {
  const banner = <HelpBanner reason={view.getHelp} onOpen={onGetHelp} />
  const rest = (
    <>
      <AlreadyTried tried={tried} now={now} />
      {view.name !== 'nothingLeft' && (
        <p className="quiet">The app starts from our own guesses, not patient data. You know more than it does.</p>
      )}
      <button type="button" onClick={onNormal}>Their normal</button>
      <Sharing onInvite={onInvite} />
      <Stop busy={busy} onStop={onStop} />
    </>
  )

  if (view.name === 'nothingLeft') {
    return (
      <Screen title="No check to suggest right now" onGetHelp={onGetHelp}>
        {banner}
        <p>Checks you couldn’t try come back after 15 minutes.</p>
        {rest}
      </Screen>
    )
  }

  if (view.name === 'check') {
    const { cause, reasons, sureness } = view
    const answer = (result: Result) => () => onResult(cause, result)
    return (
      <Screen
        key="doing" // a new screen, so focus moves even though the title is the same as in the offer
        title={CHECKS[cause].name} label={HOW_SURE[sureness]} onGetHelp={onGetHelp}
        actions={(
          <div className="answers">
            <button type="button" className="main" disabled={busy} onClick={answer('helped')}>Helped</button>
            <button type="button" disabled={busy} onClick={answer('didntHelp')}>Didn’t help</button>
            <button type="button" disabled={busy} onClick={answer('couldntTry')}>Couldn’t try</button>
          </div>
        )}
      >
        {banner}
        <p className="how">{CHECKS[cause].how}</p>
        <Why reasons={reasons} />
        {rest}
      </Screen>
    )
  }

  const { options, sureness } = view
  const [only] = options
  const isChoice = options.length > 1
  return (
    <Screen
      title={isChoice ? 'Pick the one that fits better' : CHECKS[only!.cause].name}
      label={HOW_SURE[sureness]} onGetHelp={onGetHelp}
    >
      {banner}
      {options.map((option) => (
        <OptionCard key={option.cause} option={option} named={isChoice} busy={busy} onStart={onStart} />
      ))}
      {rest}
    </Screen>
  )
}

interface OptionProps { option: Option; named: boolean; busy: boolean; onStart: (cause: CauseId) => void }

function OptionCard({ option: { cause, reasons }, named, busy, onStart }: OptionProps) {
  const { name, how } = CHECKS[cause]
  return (
    <section className="option">
      {named && <h2>{name}</h2>}
      <p className="how">{how}</p>
      <Why reasons={reasons} />
      <button type="button" className="main" disabled={busy} onClick={() => onStart(cause)}>Start: {name}</button>
    </section>
  )
}

function Why({ reasons }: { reasons: string[] }) {
  return (
    <ul className="why" aria-label="Why this one">
      {reasons.map((reason) => <li key={reason}>{reason}</li>)}
    </ul>
  )
}

function AlreadyTried({ tried, now }: { tried: Tried[]; now: number }) {
  if (tried.length === 0) return null
  return (
    <section>
      <h2 id="tried">Already tried</h2>
      <ul className="tried" aria-labelledby="tried">
        {tried.toReversed().map((t) => (
          <li key={`${t.at} ${t.cause}`}>
            <strong>{CHECKS[t.cause].name}</strong>
            <span>{resultText(t)}, {minutesAgo(now - t.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function resultText({ result, stillCalm }: Tried): string {
  if (result === 'couldntTry') return 'Couldn’t try'
  if (result === 'didntHelp') return 'Didn’t help'
  return stillCalm === false ? 'Helped, but didn’t last' : 'Helped'
}

function minutesAgo(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  return minutes < 1 ? 'just now' : `${minutes} min ago`
}

function Stop({ busy, onStop }: { busy: boolean; onStop: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button type="button" className="plain" onClick={() => setAsking(true)}>Stop searching</button>
  return (
    <section className="option">
      <p>Stop? The next search starts from the beginning.</p>
      <div className="answers">
        <button type="button" onClick={() => setAsking(false)}>Keep going</button>
        <button type="button" disabled={busy} onClick={onStop}>Yes, stop</button>
      </div>
    </section>
  )
}
