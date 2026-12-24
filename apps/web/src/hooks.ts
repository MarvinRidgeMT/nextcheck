import { useEffect, useReducer, useRef, useState } from 'react'
import { keepClockUp, now, thisCircle } from './db'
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

/** Runs one save at a time, so a double tap can't answer twice. */
export function useSave() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function save(write: () => Promise<void>): Promise<void> {
    if (running.current) return
    running.current = true
    setBusy(true)
    setFailed(false)
    try {
      await write()
    } catch (error) {
      console.error(error)
      setFailed(true)
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return { busy, failed, save }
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
  if (invitation) history.replaceState(null, '', location.pathname)
  return invitation?.circleId === thisCircle() ? null : invitation
}
