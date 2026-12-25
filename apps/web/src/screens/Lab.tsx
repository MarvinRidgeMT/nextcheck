import { useEffect, useState } from 'react'
import { inWords, MEASURES, percent, quotedApp, readResults, type PatternRow, type Results } from '../lab'
import { MADE_UP, type MadeUp } from '../madeUp'
import { usePatterns } from '../usePatterns'
import { PatternResult } from './Patterns'
import { Screen } from './Screen'

interface Props { onBack: () => void; onGetHelp: () => void }

/** For judges: how we tested the app, including where it lost. */
export function Lab({ onBack, onGetHelp }: Props) {
  const results = useResults()
  return (
    <Screen
      title="Lab: how we tested this" onGetHelp={onGetHelp}
      actions={<button type="button" className="main" onClick={onBack}>Back</button>}
    >
      <p className="option"><strong>Simulated.</strong> The rates are our guesses, not patient data. No real person is in these results.</p>
      {results === 'loading' && <p role="status">Loading the results…</p>}
      {results === 'failed' && <p role="alert" className="error">This phone couldn’t open the saved results. Go back and try again.</p>}
      {typeof results === 'object' && <Search results={results} />}
      <TryPatterns />
      {typeof results === 'object' && <PatternNumbers {...results.patterns} />}
    </Screen>
  )
}

function useResults(): Results | 'loading' | 'failed' {
  const [results, setResults] = useState<Results | 'loading' | 'failed'>('loading')
  useEffect(() => {
    const leaving = new AbortController()
    fetch('/sim.json', { signal: leaving.signal })
      .then((response) => response.json())
      .then((file) => setResults(readResults(file)))
      .catch((error: unknown) => {
        if (leaving.signal.aborted) return
        console.error(error)
        setResults('failed')
      })
    return () => leaving.abort()
  }, [])
  return results
}

function Search({ results }: { results: Results }) {
  const { one, two, apps, episodes, seed, assumptions } = results
  const app = quotedApp(results)
  return (
    <section>
      <h2>Finding the cause</h2>
      <p>We made up {episodes.toLocaleString('en-US')} upsets and let the app and two kinds of sensible caregivers search for the cause.</p>
      <ul>{inWords(results).map((text) => <li key={text}>{text}</li>)}</ul>
      <table>
        <caption>Simulated: upsets solved</caption>
        <thead><tr><th scope="col">When</th><th scope="col">App</th><th scope="col">One person</th><th scope="col">Two people</th></tr></thead>
        <tbody>
          {MEASURES.map(([measure, label]) => (
            <tr key={measure}>
              <th scope="row">{label}</th>
              {[app, one, two].map((row) => <td key={row.searcher}>{percent(row[measure])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        The app’s numbers are guesses, so here they are knocked off by a typical amount. Within 30 minutes it solved
        {' '}{apps.map((row) => `${percent(row.fixedBy30)} with ${HOW_FAR_OFF[String(row.wrongness)] ?? `guesses off by ${row.wrongness}`}`).join(', ')}.
      </p>
      <Assumptions items={assumptions} seed={seed} />
    </section>
  )
}

const HOW_FAR_OFF: Record<string, string> = {
  0: 'guesses that are exactly right', 0.4: 'guesses that are somewhat off', 0.8: 'guesses that are far off',
}

/** Runs the pattern finder that ships, on made-up records. Nothing here goes into the shared record. */
function TryPatterns() {
  const [person, setPerson] = useState<MadeUp>(MADE_UP[0]!)
  const { found, counted } = usePatterns(person.state, person.now)
  return (
    <section>
      <h2>Try the pattern finder</h2>
      <p><strong>Made-up data.</strong> These people aren’t real. Pick one:</p>
      <div className="answers" role="group" aria-label="Made-up person">
        {MADE_UP.map((one) => (
          <button key={one.name} type="button" className="choice" aria-pressed={one === person} onClick={() => setPerson(one)}>{one.name}</button>
        ))}
      </div>
      <p>{person.about} {person.name} has {person.state.episodes.length} upset days in {person.state.daily.length} days.</p>
      <PatternResult found={found} counted={counted} />
    </section>
  )
}

function PatternNumbers({ rows, spells, twoDays, ever, assumptions }: Results['patterns']) {
  const amounts = [...new Set(rows.map((row) => row.upsetDays))]
  const lost = [...new Set(rows.map((row) => row.forgotten))]
  const most = Math.max(...[...rows, ...spells, ...twoDays].map((row) => row.falseAlarms))
  return (
    <section>
      <h2>How often it is right</h2>
      <p>The pattern finder is slow. With few upsets it misses most links, and forgotten taps make it slower.</p>
      <table>
        <caption>Simulated: strong links that were found</caption>
        <thead><tr><th scope="col">Upset days</th>{lost.map((share) => <th key={share} scope="col">{percent(share)} of taps forgotten</th>)}</tr></thead>
        <tbody>
          {amounts.map((amount) => (
            <tr key={amount}>
              <th scope="row">{amount}</th>
              {rows.filter((row) => row.upsetDays === amount).map((row) => <td key={row.forgotten}>{percent(row.found)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        It does worse when upsets come in bad spells. With {percent(spells[0]!.forgotten)} of taps forgotten, it found
        {' '}{spells.map(inWordsFor).join(' and ')}.
      </p>
      <p>No poop for 2 days is harder to find: {twoDays.map(inWordsFor).join(', ')}.</p>
      <p>
        It can also show a link that isn’t there. One look did that for up to {percent(most)} of made-up people with no link.
        Looking again after every upset, up to {ever.upsetDays} of them, it happened at least once for {percent(ever.falseAlarms)}.
      </p>
      <Assumptions items={assumptions} />
    </section>
  )
}

const inWordsFor = ({ found, upsetDays, inSpells }: PatternRow) => `${percent(found)} at ${upsetDays} upset days${inSpells ? ' in bad spells' : ''}`

function Assumptions({ items, seed }: { items: string[]; seed?: number }) {
  return (
    <details>
      <summary>What we assumed</summary>
      <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
      {seed !== undefined && <p className="quiet">These are the results of seed {seed}, chosen before we ran it.</p>}
    </details>
  )
}
