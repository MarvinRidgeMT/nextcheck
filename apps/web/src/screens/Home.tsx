import type { State } from 'log'
import type { NewEvent } from '../db'
import { changesNow } from '../days'
import { followUps } from '../questions'
import { FollowUps, type Answer } from './FollowUps'
import { Screen } from './Screen'
import { Sharing } from './Sharing'
import { Today } from './Today'

interface Props {
  state: State
  now: number
  busy: boolean
  onStart: () => void
  onLog: (event: NewEvent) => void
  onAnswer: (ids: string[], answer: Answer) => void
  onNormal: () => void
  onDoctor: () => void
  onInvite: () => void
}

export function Home({ state, now, busy, onStart, onLog, onAnswer, onNormal, onDoctor, onInvite }: Props) {
  return (
    <Screen
      title="NextCheck"
      actions={<button type="button" className="main huge" onClick={onStart}>Something’s wrong</button>}
    >
      <p className="lead">For when someone who can’t speak is upset, and you don’t know why.</p>
      <p>You get one thing to check at a time, and the reason for it. It works with no signal.</p>
      <p className="quiet">NextCheck does not diagnose. If you are worried, get medical help.</p>
      <FollowUps items={followUps(state.questions, now).filter((item) => item.isDue)} busy={busy} onAnswer={onAnswer} />
      <Today daily={state.daily} changes={changesNow(state, now)} now={now} onLog={onLog} />
      <section>
        <button type="button" onClick={onNormal}>Their normal</button>
        <button type="button" onClick={onDoctor}>Page for the doctor</button>
      </section>
      <Sharing onInvite={onInvite} />
    </Screen>
  )
}
