import type { State } from 'log'
import { CalendarSearch, ListChecks, Stethoscope, UserRound } from 'lucide-react'
import { useMemo } from 'react'
import { changesNow, dayOf } from '../days'
import { shortName } from '../profile'
import { followUps } from '../questions'
import { Different } from './Different'
import { FollowUps, type Answer } from './FollowUps'
import { aboutTitle } from './Normal'
import { Row } from './Row'
import { Saved } from './Saved'
import { Screen } from './Screen'
import { ShareRow, SharingProblem } from './Sharing'
import { answeredToday, TODAY } from './Today'

interface Props {
  state: State
  now: number
  busy: boolean
  /** How many answers about a question have been saved. */
  answered: number
  onStart: () => void
  onAnswer: (ids: string[], answer: Answer) => void
  onToday: () => void
  onNormal: () => void
  onDoctor: () => void
  onPatterns: () => void
  onLab: () => void
  onInvite: () => void
  onGetHelp: () => void
}

/** One thing to tap when they are upset. Then what is waiting for an answer, then everything else. */
export function Home({ state, now, busy, answered, onStart, onAnswer, onToday, onNormal, onDoctor, onPatterns, onLab, onInvite, onGetHelp }: Props) {
  const today = dayOf(now)
  const name = shortName(state.profile)
  // Looks at every day that was logged, so only do it again after a new event or a new day.
  const changes = useMemo(() => changesNow(state, now), [state, today])
  return (
    <Screen title={name ? `How is ${name} today?` : 'How are they today?'} onGetHelp={onGetHelp}>
      <button type="button" className="main huge" onClick={onStart}>{name ? `${name} is upset now` : 'They’re upset now'}</button>
      <Saved count={answered} />
      <FollowUps items={followUps(state.questions, now).filter((item) => item.isDue)} busy={busy} onAnswer={onAnswer} />
      <Different changes={changes} />
      <SharingProblem />
      <ul className="rows">
        <Row icon={ListChecks} title={TODAY} line={answeredToday(state.daily, now)} onClick={onToday} />
        <Row icon={UserRound} title={aboutTitle(name)} line="What’s normal, what helps" onClick={onNormal} />
        <Row icon={Stethoscope} title="Page for the doctor" line="One page to print" onClick={onDoctor} />
        <Row icon={CalendarSearch} title="Patterns" line="What keeps happening before an upset" onClick={onPatterns} />
        <ShareRow onInvite={onInvite} />
      </ul>
      <p className="quiet">NextCheck doesn’t diagnose. If you’re worried, get medical help.</p>
      <button type="button" className="plain" onClick={onLab}>How we tested this</button>
    </Screen>
  )
}
