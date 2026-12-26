import type { Tried } from 'engine'
import { Check, Minus, RotateCcw, X, type LucideIcon } from 'lucide-react'
import { CHECKS } from '../words'

interface Props {
  /** Oldest first. */
  tried: Tried[]
  now: number
  /** The last one was just added here, so show it arriving. */
  hasNew: boolean
}

/** What has been tried, leading down to the check to do now. Whoever takes over sees exactly this. */
export function Trail({ tried, now, hasNew }: Props) {
  if (tried.length === 0) return null
  return (
    <ol className={hasNew ? 'trail has-new' : 'trail'} aria-label="Already tried">
      {tried.map((one) => {
        const { icon: Icon, text, kind } = outcomeOf(one)
        return (
          <li key={`${one.at} ${one.cause}`}>
            <span className={`mark ${kind}`}><Icon /></span>
            <strong>{CHECKS[one.cause].name}</strong>
            <span className="result">{text}, {minutesAgo(now - one.at)}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Always a mark and a word, never colour alone. */
function outcomeOf({ result, stillCalm }: Tried): { icon: LucideIcon; text: string; kind: string } {
  if (result === 'couldntTry') return { icon: Minus, text: 'Couldn’t try', kind: 'skipped' }
  if (result === 'didntHelp') return { icon: X, text: 'Didn’t help', kind: 'failed' }
  if (stillCalm === false) return { icon: RotateCcw, text: 'Helped, but didn’t last', kind: 'failed' }
  return { icon: Check, text: 'Helped', kind: 'helped' }
}

function minutesAgo(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  return minutes < 1 ? 'just now' : `${minutes} min ago`
}
