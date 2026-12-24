import { useEffect, useReducer, useRef, useState } from 'react'
import { keepClockUp, now } from './db'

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
