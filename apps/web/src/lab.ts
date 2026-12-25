type Searcher = 'app' | 'oneCaregiver' | 'twoCaregivers'
interface SearchRow { searcher: Searcher; wrongness: number | null; fixedBy15: number; fixedBy30: number; fixedBy60: number; painFixedBy30: number }
type Measure = 'fixedBy15' | 'fixedBy30' | 'fixedBy60' | 'painFixedBy30'
export interface PatternRow { upsetDays: number; inSpells: boolean; forgotten: number; found: number; falseAlarms: number }

/** What the benchmark saved in sim.json. SIMULATED. */
export interface Results {
  episodes: number
  seed: number
  assumptions: string[]
  one: SearchRow
  two: SearchRow
  /** The app, from guesses that are exactly right to guesses that are far off. */
  apps: SearchRow[]
  patterns: {
    assumptions: string[]
    rows: PatternRow[]
    /** Where upsets come in bad spells. */
    spells: PatternRow[]
    /** Where the link looks back 2 days, like "no poop for 2 days". */
    twoDays: PatternRow[]
    ever: { upsetDays: number; runs: number; falseAlarms: number }
  }
}

/** We don't expect our guesses to be exactly right, so this is the row we quote. */
const QUOTED = 0.4
/** Our guess at how big a gap has to be before it means anything. */
const NOISE = 0.02

export const MEASURES: [measure: Measure, label: string][] = [
  ['fixedBy15', 'Within 15 minutes'],
  ['fixedBy30', 'Within 30 minutes'],
  ['fixedBy60', 'Within 60 minutes'],
  ['painFixedBy30', 'Pain, within 30 minutes'],
]

/** Throws unless the file is complete and labelled as simulated. */
export function readResults(file: unknown): Results {
  const { simulated, rows = [], patterns, ...rest } = (file ?? {}) as { simulated?: boolean; rows?: SearchRow[] } & Partial<Results>
  const [one, two] = (['oneCaregiver', 'twoCaregivers'] as const).map((name) => rows.find((row) => row.searcher === name))
  const apps = rows.filter((row) => row.searcher === 'app')
  if (simulated !== true || !one || !two || !apps.some(isQuoted) || !patterns?.rows.length || !patterns.spells?.length || !patterns.twoDays?.length) throw new Error('The saved results are not complete')
  return { ...rest, one, two, apps, patterns } as Results
}

const isQuoted = ({ wrongness }: SearchRow) => wrongness === QUOTED
export const quotedApp = ({ apps }: Results): SearchRow => apps.find(isQuoted)!
/** Never says "100%" when a few were missed, or "0%" when there were some. */
export function percent(share: number): string {
  if (share > 0 && share < 0.005) return 'under 1%'
  if (share < 1 && share >= 0.995) return 'over 99%'
  return `${Math.round(share * 100)}%`
}

export type Verdict = 'won' | 'lost' | 'about the same'
export function verdict(app: number, people: number): Verdict {
  if (Math.abs(app - people) < NOISE) return 'about the same'
  return app > people ? 'won' : 'lost'
}

/** The results in plain sentences, with the losses first. */
export function inWords(results: Results): string[] {
  const { one, two } = results
  const app = quotedApp(results)
  const sentence = (measure: Measure, start: string, end = '') =>
    `${start} the app solved ${percent(app[measure])}${end}. One caregiver solved ${percent(one[measure])}, and two solved ${percent(two[measure])}. `
    + `The app ${against(verdict(app[measure], one[measure]), verdict(app[measure], two[measure]))}.`
  return [
    sentence('fixedBy30', 'Within 30 minutes,'),
    sentence('painFixedBy30', 'When it was pain,', ' within 30 minutes'),
    sentence('fixedBy60', 'Within 60 minutes,'),
  ]
}

const AGAINST: Record<Verdict, string> = { won: 'won against', lost: 'lost to', 'about the same': 'did about the same as' }
const against = (one: Verdict, two: Verdict): string =>
  (one === two ? `${AGAINST[one]} both` : `${AGAINST[one]} one, but ${AGAINST[two]} two`)
