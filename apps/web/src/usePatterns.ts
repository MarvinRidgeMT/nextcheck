import { countUpsets, ENOUGH_UPSETS, type Pattern } from 'engine'
import type { State } from 'log'
import { useEffect, useMemo, useState } from 'react'
import { dayOf } from './days'
import { patternInput, type PatternInput } from './patterns'
import PatternWorker from './patternWorker?worker&inline'

export type Found = Pattern[] | 'notEnough' | 'looking' | 'failed'
export interface Patterns extends Pick<PatternInput, 'suspects' | 'actedOn'> {
  found: Found
  /** The same, but the last answer stays while a newer one is worked out, unless somebody acted on a link since. */
  latest: Found
  /** Upset days so far that are far enough apart to count. */
  counted: number
}

/** The repeating links in this record. Looks again only when the record or the date changes. */
export function usePatterns(state: State, now: number): Patterns {
  const today = dayOf(now)
  const input = useMemo(() => patternInput(state, now), [state, today])
  const counted = countUpsets(input.episodes)
  const isEnough = counted >= ENOUGH_UPSETS
  const key = JSON.stringify(input)
  const acted = JSON.stringify(input.actedOn)
  const [answer, setAnswer] = useState<{ key: string; acted: string; found: Found }>()

  useEffect(() => {
    if (!isEnough) return
    const fail = (reason: unknown) => {
      console.error('Could not look for patterns', reason)
      setAnswer({ key, acted, found: 'failed' })
    }
    try {
      // Built into the page, so an update can't take the file away while the page is open.
      const worker = new PatternWorker()
      worker.onmessage = ({ data }: MessageEvent<Found>) => setAnswer({ key, acted, found: data })
      worker.onerror = (event) => fail(event.message)
      worker.postMessage(JSON.parse(key))
      return () => worker.terminate()
    } catch (error) {
      fail(error)
    }
  }, [key, acted, isEnough])

  const found = !isEnough ? 'notEnough' : answer?.key === key ? answer.found : 'looking'
  const latest = found === 'looking' && answer?.acted === acted ? answer.found : found
  return { found, latest, counted, suspects: input.suspects, actedOn: input.actedOn }
}
