import { CAUSES, type CauseId } from 'engine'
import type { State } from 'log'
import { useCallback, useEffect, useState, type FocusEvent, type RefObject } from 'react'
import { dayOf } from '../days'
import { appendAll, currentState, isThisRecord, now, thisCircle } from '../db'
import { changedFields, draftOf, LONGEST_NAME, NO_EDITS, settle, type Draft, type Edits } from '../profile'
import { CHECKS } from '../words'
import { aboutTitle } from './Normal'
import { HOURS_SLEPT, Pick, YES_NO } from './Pick'
import { Screen } from './Screen'

/** What was typed and isn't in the record yet, and whose record it is for. */
export interface Form { circleId: string; edits: Edits }

interface Props {
  profile: State['profile']
  form: RefObject<Form>
  /** Resolves to false if it couldn't be saved. */
  queue: (write: () => Promise<void>) => Promise<boolean>
  onDone: () => void
  onGetHelp: () => void
}

/**
 * The interview. Saves each answer as you go, so nothing is lost if the phone is put away halfway.
 * Only what is being typed is kept here. The rest is the record itself, so answers from other phones show up.
 */
export function EditNormal({ profile, form, queue, onDone, onGetHelp }: Props) {
  const [typing, setTyping] = useState(form.current)
  // What was typed about someone else, before this phone joined another record, doesn't belong here.
  const edits = isThisRecord(typing.circleId) ? typing.edits : NO_EDITS
  const draft: Draft = { ...draftOf(profile), ...edits.typed }

  const change = useCallback((next: Edits) => {
    form.current = { circleId: thisCircle(), edits: next }
    setTyping(form.current)
  }, [form])

  const saveDraft = useCallback((isFinished = true) => queue(async () => {
    const { circleId, edits: { typed, base } } = form.current
    if (!isThisRecord(circleId)) return
    const current = currentState().profile
    const record = draftOf(current)
    const events = changedFields({ ...record, ...typed }, { ...record, ...base }, current, dayOf(now()))
    if (events.length > 0) await appendAll(events)
    change(settle(form.current.edits, typed, isFinished))
  }), [form, queue, change])

  function type(field: keyof Draft, value: Draft[keyof Draft]) {
    const { typed, base } = edits
    change({ typed: { ...typed, [field]: value }, base: field in base ? base : { ...base, [field]: draft[field] } })
  }
  function pick(field: keyof Draft, value: Draft[keyof Draft]) {
    type(field, value)
    void saveDraft()
  }

  /** Putting the app away sends this too, but then the box is still the active one and they may go on typing. */
  const leave = (event: FocusEvent) => { void saveDraft(document.activeElement !== event.currentTarget) }

  // Also when the app is put away, or an emergency on another phone takes over the screen.
  useEffect(() => {
    const onHide = () => { void saveDraft(false) }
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
        onChange={(event) => type(field, event.target.value)} onBlur={leave}
      />
    </label>
  )
  const toggle = (cause: CauseId) =>
    pick('pastCauses', CAUSES.filter((one) => (one === cause) !== draft.pastCauses.includes(one)))

  return (
    <Screen
      title={aboutTitle('')} onGetHelp={onGetHelp}
      actions={(
        <button type="button" className="main" onClick={async () => { if (await saveDraft()) onDone() }}>Done</button>
      )}
    >
      <p>Skip anything you’re not sure of. It saves as you go, and every phone that shares this record can read it.</p>
      <label className="field">
        First name or nickname
        <input
          type="text" autoComplete="off" maxLength={LONGEST_NAME} value={draft.name}
          onChange={(event) => type('name', event.target.value)} onBlur={leave}
        />
      </label>
      {area('pain', 'How do they show pain?', 'What you see or hear. One thing per line.')}
      {area('upset', 'How do they show they’re upset?', 'One thing per line.')}
      {area('happy', 'How do they show they’re happy?', 'One thing per line.')}
      {area('helps', 'What helps?', 'Things to do, say or offer. Leave out medicines. One thing per line.')}
      <section role="group" aria-labelledby="trouble">
        <h2 id="trouble">What may have caused trouble before?</h2>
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
