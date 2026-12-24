import { CAUSES, type CauseId } from 'engine'
import type { State } from 'log'
import { useCallback, useEffect, useRef, useState } from 'react'
import { dayOf } from '../days'
import { appendAll, now } from '../db'
import { changedFields, draftOf, type Draft } from '../profile'
import { CHECKS } from '../words'
import { HOURS_SLEPT, Pick, YES_NO } from './Pick'
import { Screen } from './Screen'

interface Props {
  profile: State['profile']
  /** Resolves to false if it couldn't be saved. */
  queue: (write: () => Promise<void>) => Promise<boolean>
  onDone: () => void
  onGetHelp: () => void
}

/** The interview. Saves each answer as you go, so nothing is lost if the phone is put away halfway. */
export function EditNormal({ profile, queue, onDone, onGetHelp }: Props) {
  const [draft, setDraft] = useState(() => draftOf(profile))
  const latest = useRef({ draft, saved: draft, profile })
  latest.current.profile = profile

  const saveDraft = useCallback(() => queue(async () => {
    const { draft: typed, saved, profile: current } = latest.current
    const events = changedFields(typed, saved, current, dayOf(now()))
    if (events.length > 0) await appendAll(events)
    latest.current.saved = typed
  }), [queue])

  function type(field: keyof Draft, value: Draft[keyof Draft]) {
    latest.current.draft = { ...latest.current.draft, [field]: value }
    setDraft(latest.current.draft)
  }
  function pick(field: keyof Draft, value: Draft[keyof Draft]) {
    type(field, value)
    void saveDraft()
  }

  // Also when the app is put away, or an emergency on another phone takes over the screen.
  useEffect(() => {
    const onHide = () => { void saveDraft() }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      void saveDraft()
    }
  }, [saveDraft])

  const area = (field: 'happy' | 'upset' | 'pain' | 'helps' | 'plan' | 'phones', label: string, hint: string) => (
    <label className="field">
      {label}
      <span className="quiet">{hint}</span>
      <textarea
        rows={3} value={draft[field]}
        onChange={(event) => type(field, event.target.value)} onBlur={() => { void saveDraft() }}
      />
    </label>
  )
  const toggle = (cause: CauseId) =>
    pick('pastCauses', CAUSES.filter((one) => (one === cause) !== draft.pastCauses.includes(one)))

  return (
    <Screen
      title="Their normal" onGetHelp={onGetHelp}
      actions={(
        <button type="button" className="main" onClick={async () => { if (await saveDraft()) onDone() }}>Done</button>
      )}
    >
      <p>Skip anything you’re not sure of. It saves as you go, and every phone that shares this record can read it.</p>
      <label className="field">
        First name or nickname
        <input
          type="text" autoComplete="off" value={draft.name}
          onChange={(event) => type('name', event.target.value)} onBlur={() => { void saveDraft() }}
        />
      </label>
      {area('pain', 'How do they show pain?', 'What you see or hear. One thing per line.')}
      {area('upset', 'How do they show they’re upset?', 'One thing per line.')}
      {area('happy', 'How do they show they’re happy?', 'One thing per line.')}
      {area('helps', 'What helps?', 'Things to do, say or offer. Leave out medicines. One thing per line.')}
      <section role="group" aria-labelledby="trouble">
        <h2 id="trouble">What has caused trouble before?</h2>
        {CAUSES.map((cause) => {
          const isOn = draft.pastCauses.includes(cause)
          return (
            <button key={cause} type="button" className="choice" aria-pressed={isOn} onClick={() => toggle(cause)}>
              {CHECKS[cause].name}
            </button>
          )
        })}
      </section>
      <section>
        <h2>A usual day</h2>
        <Pick label="Sleep in a usual night" choices={HOURS_SLEPT} value={draft.sleep} onPick={(value) => pick('sleep', value)} />
        <Pick label="Do they eat every day?" choices={YES_NO} value={draft.ate} onPick={(value) => pick('ate', value)} />
        <Pick label="Do they drink every day?" choices={YES_NO} value={draft.drank} onPick={(value) => pick('drank', value)} />
        <Pick label="Do they poop every day?" choices={YES_NO} value={draft.stool} onPick={(value) => pick('stool', value)} />
      </section>
      {area('plan', 'The family’s plan if things go wrong', 'Who to call first, and what to do. It shows on Get help.')}
      {area('phones', 'Phone numbers', 'A name and a number on each line. Each gets a call button.')}
    </Screen>
  )
}
