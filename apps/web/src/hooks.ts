import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { keepClockUp, now, thisCircle } from './db'
import { isDemo } from './demo'
import { readLink, type Invitation } from './link'

const REFRESH_EVERY = 5_000

/** The current time, refreshed every few seconds and whenever the app comes back to the front. */
export function useNow(): number {
  const [, rerender] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    const refresh = () => {
      keepClockUp() // the phone's clock may have been put back while the app was open
      rerender()
    }
    const timer = setInterval(refresh, REFRESH_EVERY)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return now()
}

/**
 * `save` runs one at a time and drops the rest, so a double tap can't answer twice.
 * `queue` is for answers that are all wanted, such as quick taps on different questions: each waits for the one before.
 */
export function useSave() {
  const running = useRef(false)
  const line = useRef<Promise<unknown>>(Promise.resolve())
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  /** Both resolve to false if it wasn't saved. */
  async function save(write: () => Promise<void>): Promise<boolean> {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setFailed(false)
    try {
      await write()
      return true
    } catch (error) {
      console.error(error)
      setFailed(true)
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const queue = useCallback((write: () => Promise<void>): Promise<boolean> => {
    const turn = line.current.then(async () => {
      try {
        await write()
        setFailed(false)
        return true
      } catch (error) {
        console.error(error)
        setFailed(true)
        return false
      }
    })
    line.current = turn
    return turn
  }, [])
  return { busy, failed, save, queue }
}

/** The invite link this phone was opened with, if any, and a way to put it away. */
export function useInvitation(): [Invitation | null, () => void] {
  const [invitation, setInvitation] = useState(newInvitation)
  useEffect(() => {
    // Opening a link while the app is already open only changes the part after the #.
    const read = () => {
      const found = newInvitation()
      if (found) setInvitation(found)
    }
    addEventListener('hashchange', read)
    return () => removeEventListener('hashchange', read)
  }, [])

  return [invitation, () => setInvitation(null)]
}

function newInvitation(): Invitation | null {
  const invitation = readLink(location.hash)
  // The link holds the key, so don't leave it in the address bar.
  if (invitation) history.replaceState(null, '', location.pathname + location.search)
  // The demo isn't a real record, so nobody can join one from there.
  if (isDemo) return null
  return invitation?.circleId === thisCircle() ? null : invitation
}
