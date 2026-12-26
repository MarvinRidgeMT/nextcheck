import { CAUSES } from 'engine'
import type { State } from 'log'
import { changesNow, dayText } from '../days'
import { upsetsIn, type Upset } from '../history'
import { followUps, questionFor, type FollowUp, type NextQuestion } from '../questions'
import { CHECKS, SIGNS } from '../words'
import { shortName } from '../profile'
import { usePatterns } from '../usePatterns'
import { FollowUps, type Answer } from './FollowUps'
import { troubleBefore, usualDay } from './Normal'
import { Saved } from './Saved'
import { Screen } from './Screen'

const RECENT_DAYS = 30
/** What fits on one printed page. Anything left out is counted on the page, never dropped quietly. */
const MOST_UPSETS = 3
const MOST_CHECKS = 3
const MOST_SIGNS = 1
const MOST_LETTERS = 120

interface Props {
  state: State
  now: number
  busy: boolean
  /** How many answers about a question have been saved. */
  answered: number
  onAsk: (question: NextQuestion) => void
  onAnswer: (ids: string[], answer: Answer) => void
  onBack: () => void
  onGetHelp: () => void
}

/** One page to hand over: their normal, what changed, what was tried, what helped, and one question. */
export function DoctorPage({ state, now, busy, answered, onAsk, onAnswer, onBack, onGetHelp }: Props) {
  const { profile, daily } = state
  const name = shortName(profile)
  const lastLogged = daily.at(-1)?.date
  const changes = changesNow(state, now)
  const upsets = upsetsIn(state.episodes).filter((upset) => now - upset.startedAt <= RECENT_DAYS * 86_400_000)
  const waiting = followUps(state.questions, now)
  // A link comes before every other question, so wait for the answer. If the phone can't look, go on without it.
  // While it looks again, the last answer stays, so the button under somebody's finger doesn't go away.
  const { latest: found } = usePatterns(state, now)
  return (
    <Screen
      title={name ? `For the doctor: ${name}` : 'For the doctor'} onGetHelp={onGetHelp}
      actions={(
        <div className="answers">
          <button type="button" onClick={onBack}>Back</button>
          <button type="button" className="main" onClick={() => print()}>Print or save</button>
        </div>
      )}
    >
      <p className="quiet">
        Written by the people who care for them, with NextCheck, on {dayText(now)}, {new Date(now).getFullYear()}.
        It lists what they saw and tried. It doesn’t say what the cause is.
      </p>
      {found === 'looking'
        ? <section className="option question"><h2>One question for you</h2><p role="status">Still looking through the record…</p></section>
        : <OneQuestion question={questionFor(state, now, Array.isArray(found) ? found : [])} asked={waiting[0]} busy={busy} onAsk={onAsk} />}
      <Saved count={answered} />
      <FollowUps items={waiting.filter((item) => item.isDue)} busy={busy} onAnswer={onAnswer} />
      <section>
        <h2>What changed</h2>
        {changes.length > 0
          ? <ul>{changes.map(({ signal, text }) => <li key={signal}>{clip([text], 300)}</li>)}</ul>
          : <p>{lastLogged
            ? `The app has no change to show today. That doesn’t mean nothing changed: it can only compare days that were logged, and it shows a one-day change only on that day. Last logged ${dayText(lastLogged)}.`
            : 'No daily taps yet, so nobody can tell.'}</p>}
      </section>
      <Tried upsets={upsets} />
      <section>
        <h2>Their normal</h2>
        <dl className="normal">
          <Row name="In pain" items={profile.pain} />
          <Row name="Upset" items={profile.upset} />
          <Row name="Happy" items={profile.happy} />
          <Row name="What helps" items={profile.helps} />
          <Row name="Possible trouble before" items={troubleBefore(state)} />
          <Row name="A usual day" items={usualDay(profile.usual)} />
        </dl>
      </section>
    </Screen>
  )
}

interface QuestionProps { question: NextQuestion | null; asked: FollowUp | undefined; busy: boolean; onAsk: (question: NextQuestion) => void }

function OneQuestion({ question, asked, busy, onAsk }: QuestionProps) {
  const text = question?.text ?? asked?.text
  return (
    <section className={text ? 'option question' : 'option question screen-only'}>
      <h2>One question for you</h2>
      {text ? <p className="lead">{clip([text], 300)}</p> : <p>Nothing to raise yet. If something worries you, ask anyway.</p>}
      {question?.askedBefore !== undefined && <p>We also asked on {dayText(question.askedBefore)}. Nobody has acted on it.</p>}
      {!question && asked && <p>We asked this on {dayText(asked.raisedAt)}. No answer is saved yet.</p>}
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
          const unsure = upsets.flatMap((upset) => upset.tried).filter((t) => t.cause === cause && t.result === 'helped' && t.stillCalm === undefined).length
          return times === 0 ? [] : [
            <li key={cause}>
              <strong>{CHECKS[cause].name}</strong>: tried {count(times)}
              {calm > 0 && `, calm after ${calm}`}
              {unsure > 0 && `, helped ${count(unsure)} but nobody saved if it lasted`}
            </li>,
          ]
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
  const { startedAt, tried, calmAfter, signs, outcome, wasStopped, feverC, painSigns } = upset
  const time = new Date(startedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const done = new Set(tried.filter((t) => t.result !== 'couldntTry').map((t) => t.cause))
  const names = [...done].map((cause) => CHECKS[cause].name)
  const notDone = [...new Set(tried.map((t) => t.cause))].filter((cause) => !done.has(cause)).map((cause) => CHECKS[cause].name)
  const shown = signs.map((flag) => SIGNS.find((sign) => sign.id === flag)?.text ?? 'Another emergency sign')
  return [
    `${dayText(startedAt)}, ${time}.`,
    ...(shown.length > 0 ? [`Emergency signs: ${some(shown, MOST_SIGNS)}. They got help.`] : outcome === 'gotHelp' ? ['They got help.'] : []),
    ...(feverC === undefined ? [] : [`Temperature: ${feverC.toFixed(1)} °C (${(feverC * 1.8 + 32).toFixed(1)} °F).`]),
    ...(painSigns ? ['Their signs of pain were showing.'] : []),
    ...(names.length > 0 ? [`Tried: ${some(names, MOST_CHECKS)}.`] : []),
    ...(notDone.length > 0 ? [`Couldn’t check: ${some(notDone, MOST_CHECKS)}.`] : []),
    ...(tried.length === 0 ? ['No check was saved.'] : []),
    ...(calmAfter.length > 0 ? [`Calm after checking: ${some(calmAfter.map((cause) => CHECKS[cause].name), MOST_CHECKS)}.`] : []),
    ...(outcome === 'noCause' ? ['No cause found.'] : []),
    ...(outcome === 'open' ? ['Still going on.'] : []),
    ...(outcome === 'unknown' ? [wasStopped ? 'They stopped the search.' : 'Nobody saved how it ended.'] : []),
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
  const lengths = items.map((_, i) => widthOf(items.slice(0, i + 1).join('; ')))
  const fitting = Math.max(1, lengths.filter((length) => length <= most).length)
  const first = items.slice(0, fitting).join('; ')
  return (widthOf(first) > most ? `${cut(first, most).trimEnd()}…` : first)
    + (items.length > fitting ? `; and ${items.length - fitting} more` : '')
}

/** Chinese, Japanese and Korean letters are about twice as wide. */
const widthOf = (text: string): number => [...text].reduce((width, letter) => width + (letter > '\u2e7f' ? 2 : 1), 0)
const cut = (text: string, most: number): string =>
  [...text].reduce((kept, letter) => (widthOf(kept + letter) <= most ? kept + letter : kept), '')
