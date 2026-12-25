import type { CauseId, Facts as KnownFacts, Result } from 'engine'
import { openSigns, type EpisodeRecord } from 'log'
import { useRef, useState, type MouseEvent } from 'react'
import { append, appendAll, thisDevice, useCircle, type NewEvent } from './db'
import { knownBefore } from './history'
import { useInvitation, useNow, useSave } from './hooks'
import { NO_EDITS } from './profile'
import type { NextQuestion } from './questions'
import { DoctorPage } from './screens/DoctorPage'
import { EditNormal, type Form } from './screens/EditNormal'
import { Facts } from './screens/Facts'
import type { Answer } from './screens/FollowUps'
import { GetHelp } from './screens/GetHelp'
import { Home } from './screens/Home'
import { Invite } from './screens/Invite'
import { Join } from './screens/Join'
import { Lab } from './screens/Lab'
import { NextCheck } from './screens/NextCheck'
import { Normal } from './screens/Normal'
import { Patterns } from './screens/Patterns'
import { RedFlags } from './screens/RedFlags'
import { StillCalm } from './screens/StillCalm'
import { StillSame } from './screens/StillSame'
import { CLAIM_LASTS, areSignsFromOthers, openSearch, signsMeant, viewOf, waitingCauses } from './search'

/** A screen opened by a tap. Everything else comes from the saved events. */
type Detour = null | 'redFlags' | 'facts' | 'getHelp' | 'invite' | 'normal' | 'editNormal' | 'doctor' | 'patterns' | 'lab'
/** An invitation can open over these. */
const CAN_WAIT: Detour[] = [null, 'invite', 'normal', 'doctor', 'patterns', 'lab']

export function App() {
  const { busy, failed, save, queue } = useSave()
  return (
    <div onClickCapture={ignoreSecondTap}>
      {failed && (
        <p role="alert" className="error save-error">
          This phone couldn’t save that. Try again. If you are worried, don’t wait: get help.
        </p>
      )}
      <CurrentScreen busy={busy} save={save} queue={queue} />
    </div>
  )
}

/** The second half of a double tap would press whatever the next screen has put under the finger. */
function ignoreSecondTap(event: MouseEvent) {
  if (event.detail < 2) return
  event.preventDefault()
  event.stopPropagation()
}

function CurrentScreen({ busy, save, queue }: Omit<ReturnType<typeof useSave>, 'failed'>) {
  const state = useCircle()
  const { profile, episodes } = state
  const { episode: openEpisode = null, parts = [], forgotten = [] } = openSearch(episodes) ?? {}
  const now = useNow()
  const [detour, setDetour] = useState<Detour>(null)
  /** Only until it is in the record, so Get help opens even if the phone can't save. */
  const [pickedFlag, setPickedFlag] = useState<string | null>(null)
  /** An old episode the caregiver has said is still going. */
  const [carriedOn, setCarriedOn] = useState<string>()
  /** Where Get help was opened from, to go back to. */
  const [helpFrom, setHelpFrom] = useState<Detour>(null)
  /** How many answers about a question were saved, so the screen can say so. */
  const [answered, setAnswered] = useState(0)
  /** Kept here, so what was typed is still there after Get help, even if the phone couldn't save it. */
  const form = useRef<Form>({ circleId: '', edits: NO_EDITS })
  const [invitation, closeInvitation] = useInvitation()
  const known = openEpisode ? knownBefore(state, openEpisode.startedAt) : undefined
  const view = viewOf(openEpisode, thisDevice(), now, carriedOn, known)

  /**
   * Saves the answer to the emergency signs, and the start of an episode if there isn't one or if facts were given.
   * The other phone may have started one meanwhile. `openSearch` joins the two, so the facts aren't lost.
   */
  function saveSigns(flag: string, known?: { facts: KnownFacts; painSigns: boolean }): Promise<void> {
    const isNew = !openEpisode || known !== undefined
    const episodeId = isNew ? crypto.randomUUID() : openEpisode.id
    const started: NewEvent[] = isNew
      ? [{ type: 'episodeStarted', data: { episodeId, ...(known ?? { facts: {}, painSigns: false }) } }]
      : []
    return appendAll([...started, { type: 'redFlagAnswered', data: { episodeId, flag } }])
  }

  function answerSigns(flag: string) {
    if (flag !== 'none') {
      setPickedFlag(flag)
      setDetour('getHelp')
      return save(async () => {
        await saveSigns(flag)
        // From here the record decides, so Get help also closes when the other phone has answered this sign.
        setPickedFlag(null)
        setDetour(null)
      })
    }
    // Facts are part of the event that starts an episode, so ask for them before saving it.
    if (!openEpisode) return setDetour('facts')
    return save(async () => {
      await saveSigns(flag)
      setDetour(null)
    })
  }

  const answerFacts = (facts: KnownFacts, painSigns: boolean) => save(async () => {
    await saveSigns('none', { facts, painSigns })
    setDetour(null)
  })

  const endAll = (reason: string, sawSigns = false) => {
    const meant = signsMeant(parts, reason, thisDevice())
    return [
      ...parts.map((part): NewEvent => {
        const seen = sawSigns ? { seen: openSigns(part).map((sign) => sign.id).filter((id) => meant.includes(id)) } : {}
        return { type: 'episodeEnded', data: { episodeId: part.id, reason, ...seen } }
      }),
      ...forgotten.map((old): NewEvent => ({ type: 'episodeEnded', data: { episodeId: old.id, reason: 'leftOpen' } })),
    ]
  }
  const end = (reason: string, next: Detour = null, sawSigns = false) => save(async () => {
    await appendAll(endAll(reason, sawSigns))
    setPickedFlag(null)
    setDetour(next)
  })

  // First, so nothing can cover an emergency.
  if (detour === 'getHelp' || view.name === 'emergency') {
    const saved = view.name === 'emergency' ? view.flags : []
    return (
      <GetHelp
        profile={profile} flags={[...new Set([...saved, ...(pickedFlag ? [pickedFlag] : [])])]}
        fromOthers={!pickedFlag && areSignsFromOthers(parts, thisDevice())}
        hasTried={(openEpisode?.tried.length ?? 0) > 0} busy={busy}
        back={openEpisode ? 'Back to the checks' : 'Back'}
        // During a search, back to the check. Otherwise to the screen it was opened from.
        onBack={() => setDetour(openEpisode ? null : helpFrom)} onSigns={() => setDetour('redFlags')}
        onEnd={(outcome) => end(outcome, outcome === 'mistake' ? 'redFlags' : null, true)}
      />
    )
  }
  const openHelp = () => {
    setHelpFrom(detour)
    setDetour('getHelp')
  }
  if (invitation && CAN_WAIT.includes(detour)) {
    const close = () => {
      closeInvitation()
      setDetour(null)
    }
    return (
      <Join
        invitation={invitation} hasRecord={state.lastClock !== ''}
        onClose={close} onGetHelp={openHelp}
      />
    )
  }
  if (detour === 'redFlags' || view.name === 'redFlags') {
    return <RedFlags busy={busy} onAnswer={answerSigns} onCancel={openEpisode ? undefined : () => setDetour(null)} />
  }
  if (detour === 'facts') return <Facts painSigns={profile.pain ?? []} busy={busy} onDone={answerFacts} />
  if (detour === 'invite') return <Invite onDone={() => setDetour(null)} />
  const goBack = () => setDetour(null)
  const openInvite = () => setDetour('invite')
  const openNormal = () => setDetour('normal')
  if (detour === 'normal') {
    return <Normal state={state} onEdit={() => setDetour('editNormal')} onBack={goBack} onGetHelp={openHelp} />
  }
  if (detour === 'patterns') return <Patterns state={state} now={now} onBack={goBack} onGetHelp={openHelp} />
  if (detour === 'lab') return <Lab onBack={goBack} onGetHelp={openHelp} />
  if (detour === 'editNormal') {
    return (
      <EditNormal
        profile={profile} form={form} queue={queue} onGetHelp={openHelp}
        onDone={() => setDetour((at) => (at === 'editNormal' ? 'normal' : at))} // Get help may have been opened meanwhile
      />
    )
  }

  const saveQuestion = async (event: () => Promise<void>) => {
    if (await save(event)) setAnswered((count) => count + 1)
  }
  const answerQuestion = (ids: string[], answer: Answer) => saveQuestion(() => appendAll(
    ids.map((questionId): NewEvent => ({ type: 'questionAnswered', data: { questionId, answer } })),
  ))
  if (detour === 'doctor') {
    const ask = ({ rule, about, text }: NextQuestion) =>
      saveQuestion(() => append('questionRaised', { questionId: crypto.randomUUID(), rule, text, ...(about && { about }) }))
    return (
      <DoctorPage
        state={state} now={now} busy={busy} answered={answered}
        onAsk={ask} onAnswer={answerQuestion} onBack={goBack} onGetHelp={openHelp}
      />
    )
  }
  if (view.name === 'home' || !openEpisode) {
    return (
      <Home
        state={state} now={now} busy={busy} answered={answered}
        onStart={() => setDetour('redFlags')} onLog={(event) => { void queue(() => appendAll([event])) }}
        onAnswer={answerQuestion} onNormal={openNormal} onDoctor={() => setDetour('doctor')}
        onPatterns={() => setDetour('patterns')} onLab={() => setDetour('lab')} onInvite={openInvite}
      />
    )
  }

  const episodeId = openEpisode.id

  if (view.name === 'stale') {
    const carryOn = () => {
      setCarriedOn(episodeId)
      setDetour('redFlags')
    }
    return <StillSame busy={busy} onNew={() => end('leftOpen', 'redFlags')} onSame={carryOn} onGetHelp={openHelp} />
  }
  if (view.name === 'calm') {
    const answerCalm = (stillCalm: boolean) => save(() => appendAll([
      ...parts.flatMap((part) => waitingCauses(part).map((causeId): NewEvent =>
        ({ type: 'calmConfirmed', data: { episodeId: part.id, causeId, stillCalm } }))),
      ...(stillCalm ? endAll('calm') : []),
    ]))
    return <StillCalm view={view} now={now} busy={busy} onAnswer={answerCalm} onGetHelp={openHelp} />
  }

  // `now` is the time this offer was worked out for, so the same reasons can be found again later.
  const start = (causeId: CauseId) =>
    save(() => append('checkClaimed', { episodeId, causeId, until: now + CLAIM_LASTS }))
  const answer = (causeId: CauseId, result: Result) => {
    const isMine = (part: EpisodeRecord) =>
      part.claims.some((claim) => claim.cause === causeId && claim.deviceId === thisDevice())
    const claimedIn = parts.findLast(isMine)?.id ?? episodeId
    return save(() => append('checkResult', { episodeId: claimedIn, causeId, result }))
  }
  return (
    <NextCheck
      view={view} tried={openEpisode.tried} now={now} busy={busy}
      onStart={start} onResult={answer} onStop={() => end('stopped')} onGetHelp={openHelp}
      onNormal={openNormal} onInvite={openInvite}
    />
  )
}
