import { seededRandom, type Daily } from 'engine'
import { replay, type EpisodeRecord, type State } from 'log'
import { dayOf } from './days'

// MADE-UP PEOPLE for the Lab. Not the Maya of the demo, who has her own record in maya.ts.
// Nobody here is real, and none of this is ever saved in the shared record.

export interface MadeUp { name: string; about: string; state: State; now: number }

const DAY = 86_400_000
const LAST_DAY = new Date(2026, 11, 20, 15).getTime()
const NIGHTS = [7, 8, 8, 8, 9, 5]

interface Recipe { days: number; seed: number; afterNoStool: number; otherwise: number }

export const MADE_UP: MadeUp[] = [
  {
    name: 'Rosa', about: 'We made her upsets follow days without a poop, to see if the app finds it.',
    ...record({ days: 150, seed: 3, afterNoStool: 0.9, otherwise: 0.1 }),
  },
  {
    name: 'Sam', about: 'We made his upsets come at any time, so there is nothing to find.',
    ...record({ days: 150, seed: 1, afterNoStool: 0.2, otherwise: 0.2 }),
  },
  {
    name: 'Ana', about: 'She has the same link as Rosa, but only 30 days are saved.',
    ...record({ days: 30, seed: 3, afterNoStool: 0.9, otherwise: 0.1 }),
  },
]

/** Daily taps that nobody forgot, and upsets that come at random, more often after 2 days without a stool. */
function record({ days, seed, afterNoStool, otherwise }: Recipe): Pick<MadeUp, 'state' | 'now'> {
  const random = seededRandom(seed)
  const stool = Array.from({ length: days }, () => random() < 0.6)
  const all = stool.map((hadStool, i) => {
    const at = LAST_DAY - (days - i) * DAY
    const hadNone = i >= 2 && !stool[i - 1] && !stool[i - 2]
    const isUpset = random() < (hadNone ? afterNoStool : otherwise)
    const day: Daily = {
      date: dayOf(at), stool: hadStool, same: !isUpset, ate: random() < 0.95, drank: random() < 0.97,
      sleepHours: NIGHTS[Math.floor(random() * NIGHTS.length)]!,
    }
    return { at, day, isUpset }
  })
  const episodes = all.filter((one) => one.isUpset).map(({ at }): EpisodeRecord => ({
    id: `made-up-${at}`, startedAt: at, ended: { at: at + 30 * 60_000, reason: 'stopped' },
    facts: {}, painSigns: false, redFlags: [], claims: [], tried: [{ cause: 'noise', result: 'didntHelp', at: at + 10 * 60_000 }],
  }))
  return { now: LAST_DAY, state: { ...replay([]), daily: all.map((one) => one.day), episodes } }
}
