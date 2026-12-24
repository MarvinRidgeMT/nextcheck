import { CAUSES } from 'engine'
import type { State } from 'log'
import { changesNow, dayText } from '../days'
import { upsetsIn, type Upset } from '../history'
import { followUps, questionFor, type NextQuestion } from '../questions'
import { CHECKS, SIGNS } from '../words'
import { FollowUps, type Answer } from './FollowUps'
import { troubleBefore, usualDay } from './Normal'
import { Screen } from './Screen'

const RECENT_DAYS = 30
/** What fits on one printed page. Anything left out is counted on the page, never dropped quietly. */
const MOST_UPSETS = 4
const MOST_CHECKS = 3
const MOST_SIGNS = 2
const MOST_LETTERS = 180

interface Props {
  state: State
  now: number
  busy: boolean
  onAsk: (question: NextQuestion) => void
  onAnswer: (ids: string[], answer: Answer) => void
  onBack: () => void
  onGetHelp: () => void
}

/** One page to hand over: their normal, what changed, what was tried, what helped, and one question. */
export function DoctorPage({ state, now, busy, onAsk, onAnswer, onBack, onGetHelp }: Props) {
  const { profile, daily } = state
  const changes = changesNow(state, now)
  const upsets = upsetsIn(state.episodes).filter((upset) => now - upset.startedAt <= RECENT_DAYS * 86_400_000)
  const waiting = followUps(state.questions, now)
  return (
    <Screen
      title={profile.name ? `For the doctor: ${clip([profile.name], 40)}` : 'For the doctor'} onGetHelp={onGetHelp}
      actions={(
        <div className="answers">
          <button type="button" className="main" onClick={onBack}>Back</button>
          <button type="button" onClick={() => print()}>Print or save</button>
        </div>
      )}
    >
      <p className="quiet">
        Written by the people who care for them, with NextCheck, on {dayText(now)}, {new Date(now).getFullYear()}.
        It lists what they saw and tried. It doesn’t say what the cause is.
      </p>
      <OneQuestion question={questionFor(state, now)} asked={waiting[0]?.text} busy={busy} onAsk={onAsk} />
      <FollowUps items={waiting} busy={busy} onAnswer={onAnswer} />
      <section>
        <h2>What changed</h2>
        {changes.length > 0
          ? <ul>{changes.map(({ signal, text }) => <li key={signal}>{clip([text], 300)}</li>)}</ul>
          : <p>{daily.length === 0 ? 'No daily taps yet, so nobody can tell.' : 'The daily taps show no change right now.'}</p>}
      </section>
      <Tried upsets={upsets} />
      <section>
        <h2>Their normal</h2>
        <dl className="normal">
          <Row name="In pain" items={profile.pain} />
          <Row name="Upset" items={profile.upset} />
          <Row name="Happy" items={profile.happy} />
          <Row name="What helps" items={profile.helps} />
          <Row name="Trouble before" items={troubleBefore(state)} />
          <Row name="A usual day" items={usualDay(profile.usual)} />
        </dl>
      </section>
    </Screen>
  )
}

interface QuestionProps { question: NextQuestion | null; asked: string | undefined; busy: boolean; onAsk: (question: NextQuestion) => void }

function OneQuestion({ question, asked, busy, onAsk }: QuestionProps) {
  const text = question?.text ?? asked
  return (
    <section className="option question">
      <h2>One question for you</h2>
      {text ? <p className="lead">{clip([text], 400)}</p> : <p>Nothing to raise yet. If something worries you, ask anyway.</p>}
      {question?.askedBefore !== undefined && <p>We also asked on {dayText(question.askedBefore)}. Nobody has acted on it.</p>}
      {question && (
        <div className="screen-only">
          <button type="button" disabled={busy} onClick={() => onAsk(question)}>We asked this</button>
          <p className="quiet">Tap it once you have. In 7 days the app asks if anyone acted on it.</p>
        </div>
      )}
    </section>
  )
}

function Tried({ upsets }: { upsets: Upset[] }) {
  const title = <h2>Upsets in the last {RECENT_DAYS} days: {upsets.length}</h2>
  if (upsets.length === 0) return <section>{title}<p>No upsets saved.</p></section>
  const latest = upsets.slice(-MOST_UPSETS).reverse()
  const left = upsets.length - latest.length
  return (
    <section>
      {title}
      <ul className="checks" aria-label="What was tried">
        {CAUSES.flatMap((cause) => {
          const times = upsets.flatMap((upset) => upset.tried).filter((t) => t.cause === cause && t.result !== 'couldntTry').length
          const calm = upsets.filter((upset) => upset.calmAfter.includes(cause)).length
          return times === 0 ? [] : [<li key={cause}><strong>{CHECKS[cause].name}</strong>: tried {count(times)}, calm after {calm}</li>]
        })}
      </ul>
      <ul aria-label="Latest upsets">
        {latest.map((upset) => <li key={upset.startedAt}>{describe(upset)}</li>)}
      </ul>
      {left > 0 && <p>And {left} earlier {left === 1 ? 'one' : 'ones'}.</p>}
    </section>
  )
}

function describe(upset: Upset): string {
  const { startedAt, tried, calmAfter, signs, outcome } = upset
  const time = new Date(startedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const names = [...new Set(tried.filter((t) => t.result !== 'couldntTry').map((t) => CHECKS[t.cause].name))]
  const shown = signs.map((flag) => SIGNS.find((sign) => sign.id === flag)?.text ?? 'Another emergency sign')
  return [
    `${dayText(startedAt)}, ${time}.`,
    ...(shown.length > 0 ? [`Emergency signs: ${some(shown, MOST_SIGNS)}. They got help.`] : outcome === 'gotHelp' ? ['They got help.'] : []),
    names.length > 0 ? `Tried: ${some(names, MOST_CHECKS)}.` : 'Nothing tried.',
    ...(calmAfter.length > 0 ? [`Calm after checking: ${some(calmAfter.map((cause) => CHECKS[cause].name), MOST_CHECKS)}.`] : []),
    ...(outcome === 'noCause' ? ['No cause found.'] : []),
    ...(outcome === 'open' ? ['Still going on.'] : []),
    ...(outcome === 'unknown' ? ['Nobody saved how it ended.'] : []),
  ].join(' ')
}

function Row({ name, items = [] }: { name: string; items?: string[] | undefined }) {
  return <div><dt>{name}</dt><dd>{items.length > 0 ? clip(items, MOST_LETTERS) : 'Not filled in yet'}</dd></div>
}

const count = (times: number) => (times === 1 ? 'once' : `${times} times`)
const some = (items: string[], most: number) =>
  items.slice(0, most).join('; ') + (items.length > most ? `; and ${items.length - most} more` : '')

/** As many items as fit, then how many were left out. */
function clip(items: string[], most: number): string {
  const lengths = items.map((_, i) => items.slice(0, i + 1).join('; ').length)
  const fitting = Math.max(1, lengths.filter((length) => length <= most).length)
  const first = items.slice(0, fitting).join('; ')
  return some([first.length > most ? `${first.slice(0, most).trimEnd()}…` : first], 1)
    + (items.length > fitting ? `; and ${items.length - fitting} more` : '')
}
