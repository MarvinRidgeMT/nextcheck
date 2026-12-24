import type { CauseId, Facts as KnownFacts, Result } from 'engine'
import { useState, type MouseEvent } from 'react'
import { append, appendAll, thisDevice, useCircle, type NewEvent } from './db'
import { useNow, useSave } from './hooks'
import { Facts } from './screens/Facts'
import { GetHelp } from './screens/GetHelp'
import { Home } from './screens/Home'
import { NextCheck } from './screens/NextCheck'
import { RedFlags } from './screens/RedFlags'
import { StillCalm } from './screens/StillCalm'
import { StillSame } from './screens/StillSame'
import { CLAIM_LASTS, viewOf } from './search'

/** A screen opened by a tap. Everything else comes from the saved events. */
type Detour = null | 'redFlags' | 'facts' | 'getHelp'

export function App() {
  const { busy, failed, save } = useSave()
  return (
    <div onClickCapture={ignoreSecondTap}>
      {failed && (
        <p role="alert" className="error save-error">
          This phone couldn’t save that. Try again. If you are worried, don’t wait: get help.
        </p>
      )}
      <CurrentScreen busy={busy} save={save} />
    </div>
  )
}

/** The second half of a double tap would press whatever the next screen has put under the finger. */
function ignoreSecondTap(event: MouseEvent) {
  if (event.detail < 2) return
  event.preventDefault()
  event.stopPropagation()
}

function CurrentScreen({ busy, save }: Pick<ReturnType<typeof useSave>, 'busy' | 'save'>) {
  const { profile, openEpisode } = useCircle()
  const now = useNow()
  const [detour, setDetour] = useState<Detour>(null)
  /** Kept here as well as in the record, so Get help opens even if the phone can't save. */
  const [pickedFlag, setPickedFlag] = useState<string | null>(null)
  /** An old episode the caregiver has said is still going. */
  const [carriedOn, setCarriedOn] = useState<string>()
  const view = viewOf(openEpisode, thisDevice(), now, carriedOn)

  /** Saves the answer to the emergency signs, and the start of the episode if there isn't one yet. */
  function saveSigns(flag: string, facts: KnownFacts = {}, painSigns = false): Promise<void> {
    const episodeId = openEpisode?.id ?? crypto.randomUUID()
    const started: NewEvent[] = openEpisode ? [] : [{ type: 'episodeStarted', data: { episodeId, facts, painSigns } }]
    return appendAll([...started, { type: 'redFlagAnswered', data: { episodeId, flag } }])
  }

  function answerSigns(flag: string) {
    if (flag !== 'none') {
      setPickedFlag(flag)
      setDetour('getHelp')
      return save(() => saveSigns(flag))
    }
    // Facts are part of the event that starts an episode, so ask for them before saving it.
    if (!openEpisode) return setDetour('facts')
    return save(async () => {
      await saveSigns(flag)
      setDetour(null)
    })
  }

  const answerFacts = (facts: KnownFacts, painSigns: boolean) => save(async () => {
    await saveSigns('none', facts, painSigns)
    setDetour(null)
  })

  const end = (reason: string, next: Detour = null) => save(async () => {
    if (openEpisode) await append('episodeEnded', { episodeId: openEpisode.id, reason })
    setPickedFlag(null)
    setDetour(next)
  })

  // First, so nothing can cover an emergency.
  if (detour === 'getHelp' || view.name === 'emergency') {
    const saved = view.name === 'emergency' ? view.flags : []
    return (
      <GetHelp
        profile={profile} flags={[...new Set([...saved, ...(pickedFlag ? [pickedFlag] : [])])]}
        hasTried={(openEpisode?.tried.length ?? 0) > 0} busy={busy}
        onBack={() => setDetour(null)} onSigns={() => setDetour('redFlags')}
        onEnd={(outcome) => end(outcome, outcome === 'mistake' ? 'redFlags' : null)}
      />
    )
  }
  if (detour === 'redFlags' || view.name === 'redFlags') {
    return <RedFlags busy={busy} onAnswer={answerSigns} onCancel={openEpisode ? undefined : () => setDetour(null)} />
  }
  if (detour === 'facts') return <Facts painSigns={profile.pain ?? []} busy={busy} onDone={answerFacts} />
  if (view.name === 'home' || !openEpisode) return <Home onStart={() => setDetour('redFlags')} />

  const episodeId = openEpisode.id
  const openHelp = () => setDetour('getHelp')

  if (view.name === 'stale') {
    const carryOn = () => {
      setCarriedOn(episodeId)
      setDetour('redFlags')
    }
    return <StillSame busy={busy} onNew={() => end('leftOpen', 'redFlags')} onSame={carryOn} onGetHelp={openHelp} />
  }
  if (view.name === 'calm') {
    const answerCalm = (stillCalm: boolean) => save(() => appendAll([
      ...view.causes.map((causeId): NewEvent => ({ type: 'calmConfirmed', data: { episodeId, causeId, stillCalm } })),
      ...(stillCalm ? [{ type: 'episodeEnded', data: { episodeId, reason: 'calm' } } satisfies NewEvent] : []),
    ]))
    return <StillCalm view={view} now={now} busy={busy} onAnswer={answerCalm} onGetHelp={openHelp} />
  }

  // `now` is the time this offer was worked out for, so the same reasons can be found again later.
  const start = (causeId: CauseId) =>
    save(() => append('checkClaimed', { episodeId, causeId, until: now + CLAIM_LASTS }))
  const answer = (causeId: CauseId, result: Result) => save(() => append('checkResult', { episodeId, causeId, result }))
  return (
    <NextCheck
      view={view} tried={openEpisode.tried} now={now} busy={busy}
      onStart={start} onResult={answer} onStop={() => end('stopped')} onGetHelp={openHelp}
    />
  )
}
