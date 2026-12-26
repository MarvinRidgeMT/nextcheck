import { useEffect, useRef, useState } from 'react'
import { isSharing } from '../db'
import type { Invitation } from '../link'
import { join, Refused } from '../sync'
import { APP_NAME, Screen } from './Screen'

interface Props {
  invitation: Invitation
  /** This phone already has episodes of its own, maybe about someone else. */
  hasRecord: boolean
  onClose: () => void
  onGetHelp: () => void
}

/** Asks first, because joining changes which record this phone shows. */
export function Join({ invitation, hasRecord, onClose, onGetHelp }: Props) {
  const [isJoining, setIsJoining] = useState(false)
  const [problem, setProblem] = useState('')
  // As it was before joining: the shared episodes arrive while this screen is still open.
  const [hadRecord] = useState(hasRecord)
  const [wasSharing] = useState(isSharing)

  // Leaving this screen, for Get help or an emergency, cancels the join. Otherwise the record could change
  // under someone who is picking an emergency sign.
  const leaving = useRef(new AbortController())
  useEffect(() => {
    const controller = new AbortController()
    leaving.current = controller
    return () => controller.abort()
  }, [])

  async function start() {
    const { signal } = leaving.current
    setIsJoining(true)
    setProblem('')
    try {
      await join(invitation, signal)
      if (!signal.aborted) onClose()
    } catch (error) {
      if (signal.aborted) return
      console.error(error)
      setProblem(reasonFor(error))
      setIsJoining(false)
    }
  }

  return (
    <Screen
      title="Join this shared record?" onGetHelp={onGetHelp} band={hadRecord ? undefined : APP_NAME}
      actions={(
        <>
          <button type="button" className="main" disabled={isJoining} onClick={start}>{isJoining ? 'Joining…' : 'Join'}</button>
          <button type="button" disabled={isJoining} onClick={onClose}>Not now</button>
        </>
      )}
    >
      {problem && <p role="alert" className="error">{problem}</p>}
      <p>You will see what the other phone has already tried, and it will see what you do.</p>
      <p><strong>Only join if you know who sent this.</strong></p>
      {wasSharing && (
        <p>This phone already shares another record. If you join this one, it leaves that one. To go back you’d need a new link.</p>
      )}
      {hadRecord && !wasSharing && (
        <p>This phone already has a record. It won’t be shared or deleted, but you won’t see it in the app after you join.</p>
      )}
    </Screen>
  )
}

function reasonFor(error: unknown): string {
  if (!(error instanceof Refused)) return 'Couldn’t join. Joining needs the internet. Try again.'
  if (error.status === 410) return 'This link no longer works. Ask for a new one from the other phone.'
  if (error.status === 429) return 'Too many tries. Wait a minute, then try again.'
  return 'Couldn’t join. Try again.'
}
