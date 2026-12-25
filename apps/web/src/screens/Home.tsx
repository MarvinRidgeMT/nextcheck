import type { State } from 'log'
import { useMemo } from 'react'
import type { NewEvent } from '../db'
import { changesNow, dayOf } from '../days'
import { followUps } from '../questions'
import { FollowUps, type Answer } from './FollowUps'
import { Saved } from './Saved'
import { Screen } from './Screen'
import { Sharing } from './Sharing'
import { Today } from './Today'

interface Props {
  state: State
  now: number
  busy: boolean
  /** How many answers about a question have been saved. */
  answered: number
  onStart: () => void
  onLog: (event: NewEvent) => void
  onAnswer: (ids: string[], answer: Answer) => void
  onNormal: () => void
  onDoctor: () => void
  onPatterns: () => void
  onLab: () => void
  onInvite: () => void
}

export function Home({ state, now, busy, answered, onStart, onLog, onAnswer, onNormal, onDoctor, onPatterns, onLab, onInvite }: Props) {
  const today = dayOf(now)
  // Looks at every day that was logged, so only do it again after a new event or a new day.
  const changes = useMemo(() => changesNow(state, now), [state, today])
  return (
    <Screen
      title="NextCheck"
      actions={<button type="button" className="main huge" onClick={onStart}>Something’s wrong</button>}
    >
      {state.lastClock === '' && (
        <>
          <p className="lead">For when someone who can’t speak is upset, and you don’t know why.</p>
          <p>You get one thing to check at a time, and the reason for it. It works with no signal.</p>
        </>
      )}
      <p className="quiet">NextCheck does not diagnose. If you are worried, get medical help.</p>
      <Saved count={answered} />
      <FollowUps items={followUps(state.questions, now).filter((item) => item.isDue)} busy={busy} onAnswer={onAnswer} />
      <Today daily={state.daily} changes={changes} now={now} onLog={onLog} />
      <section>
        <button type="button" onClick={onNormal}>Their normal</button>
        <button type="button" onClick={onDoctor}>Page for the doctor</button>
        <button type="button" onClick={onPatterns}>Patterns</button>
      </section>
      <Sharing onInvite={onInvite} />
      <button type="button" className="plain" onClick={onLab}>Lab: how we tested this</button>
    </Screen>
  )
}
