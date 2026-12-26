import type { CauseId, Result, Sureness, Tried } from 'engine'
import { UserRound } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { CHECK_ICONS } from '../icons'
import type { Doing, NothingLeft, Offer, Option } from '../search'
import { CHECKS } from '../words'
import { HelpBanner } from './HelpBanner'
import { aboutTitle } from './Normal'
import { Row } from './Row'
import { Screen, Title } from './Screen'
import { ShareRow, SharingProblem } from './Sharing'
import { Trail } from './Trail'

/** With 'close' there are two on offer, and that has a screen of its own. */
const HOW_SURE: Record<Sureness, string> = { best: 'Best next step', good: 'Good next step', close: 'Good next step' }

interface Props {
  view: Offer | Doing | NothingLeft
  /** This person's name, if it is known. */
  name: string
  /** Oldest first. */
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

/** What has been tried, then the one thing to do now. Everything else is under More. */
export function NextCheck({ view, name, tried, now, busy, onStart, onResult, onStop, onGetHelp, onNormal, onInvite }: Props) {
  const [triedBefore] = useState(tried.length)
  /** The button that opened the question about stopping. */
  const [askedFrom, setAskedFrom] = useState<HTMLElement | null>(null)
  const hasNew = view.name !== 'check' && tried.length > triedBefore

  /** `key` makes it a new screen, so focus moves even when the title stays the same. */
  const search = (key: string, check: ReactNode, actions?: ReactNode) => (
    <>
      <Screen key={key} onGetHelp={onGetHelp} actions={actions}>
        <div className="search">
          <Trail tried={tried} now={now} hasNew={hasNew} />
          <HelpBanner reason={view.getHelp} onOpen={onGetHelp} />
          <section className="now">{check}</section>
        </div>
        <SharingProblem />
        <details className="more">
          <summary>More</summary>
          <ul className="rows">
            <Row icon={UserRound} title={aboutTitle(name)} line="What’s normal, what helps" onClick={onNormal} />
            <ShareRow onInvite={onInvite} />
          </ul>
          <p className="quiet">The app starts from our own guesses, not patient data. You know more than it does.</p>
          <button type="button" className="plain" onClick={(event) => setAskedFrom(event.currentTarget)}>Stop searching</button>
        </details>
      </Screen>
      {askedFrom && <StopDialog from={askedFrom} busy={busy} onStop={onStop} onClose={() => setAskedFrom(null)} />}
    </>
  )

  if (view.name === 'nothingLeft') {
    return search('nothingLeft', (
      <>
        <Title>No check to suggest right now</Title>
        <p>Checks you couldn’t try come back after 15 minutes.</p>
      </>
    ))
  }

  if (view.name === 'check') {
    const answer = (result: Result) => () => onResult(view.cause, result)
    return search(`doing ${view.cause}`, <OneCheck option={view} label="Do this now" />, (
      <div className="answers">
        <button type="button" className="main" disabled={busy} onClick={answer('helped')}>Helped</button>
        <button type="button" disabled={busy} onClick={answer('didntHelp')}>Didn’t help</button>
        <button type="button" disabled={busy} onClick={answer('couldntTry')}>Couldn’t try</button>
      </div>
    ))
  }

  const { options, sureness } = view
  const [first] = options
  const key = `offer ${options.map(({ cause }) => cause).join(' ')}`
  if (options.length === 1) {
    return search(key, <OneCheck option={first!} label={HOW_SURE[sureness]} />, (
      <StartButton cause={first!.cause} text="Start this check" isMain busy={busy} onStart={onStart} />
    ))
  }
  return search(key, (
    <>
      <Title>Two good options</Title>
      <p>Pick the one that fits better.</p>
      {options.map((option) => (
        <section key={option.cause} className="choose">
          <CheckMark cause={option.cause} />
          <h2>{CHECKS[option.cause].title}</h2>
          <Why reasons={option.reasons} />
          <StartButton cause={option.cause} text="Start this one" isMain={option === first} busy={busy} onStart={onStart} />
        </section>
      ))}
    </>
  ))
}

function OneCheck({ option, label }: { option: Option; label: string }) {
  return (
    <>
      <p className="label">{label}</p>
      <CheckMark cause={option.cause} />
      <Title>{CHECKS[option.cause].title}</Title>
      <p className="how">{CHECKS[option.cause].how}</p>
      <Why reasons={option.reasons} />
    </>
  )
}

function CheckMark({ cause }: { cause: CauseId }) {
  const Icon = CHECK_ICONS[cause]
  return <span className="mark"><Icon /></span>
}

function Why({ reasons }: { reasons: string[] }) {
  return (
    <div className="why">
      <span aria-hidden="true">Why:</span>
      <ul aria-label="Why this one">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
    </div>
  )
}

interface StartProps { cause: CauseId; text: string; isMain: boolean; busy: boolean; onStart: (cause: CauseId) => void }

function StartButton({ cause, text, isMain, busy, onStart }: StartProps) {
  return (
    <button
      type="button" className={isMain ? 'main' : undefined} disabled={busy}
      aria-label={`${text}: ${CHECKS[cause].title}`} onClick={() => onStart(cause)}
    >
      {text}
    </button>
  )
}

interface StopProps { from: HTMLElement; busy: boolean; onStop: () => void; onClose: () => void }

/** Asked in the middle of the screen. Outside the check, so it stays open if another phone changes that meanwhile. */
function StopDialog({ from, busy, onStop, onClose }: StopProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const shown = dialog.current
    shown?.showModal()
    return () => {
      shown?.close()
      // Another phone's answer may have replaced the check, and the button with it.
      const back = from.isConnected ? from : document.querySelector<HTMLElement>('h1')
      back?.focus()
    }
  }, [from])
  /** A tap outside backs out. Get help can still be seen there, so one tap has to be enough for it. */
  const outside = ({ target, currentTarget: shown, clientX: x, clientY: y }: MouseEvent<HTMLDialogElement>) => {
    const { left, right, top, bottom } = shown.getBoundingClientRect()
    if (target !== shown || (x >= left && x <= right && y >= top && y <= bottom)) return
    shown.close()
    onClose()
    document.elementFromPoint(x, y)?.closest<HTMLElement>('.help')?.click()
  }
  const stop = () => {
    onClose() // first, or it would cover the message that it couldn't be saved
    onStop()
  }
  return (
    <dialog ref={dialog} aria-labelledby="stop-title" aria-describedby="stop-note" onClose={onClose} onClick={outside}>
      <h2 id="stop-title">Stop searching?</h2>
      <p id="stop-note">The next search starts over.</p>
      <button type="button" className="main" onClick={onClose}>Keep going</button>
      <button type="button" disabled={busy} onClick={stop}>Yes, stop</button>
    </dialog>
  )
}
