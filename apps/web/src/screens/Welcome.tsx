import { useState } from 'react'
import { APP_NAME, Screen } from './Screen'

interface Props { onStart: () => void; onSetUp: () => void; onGetHelp: () => void }

/** The first thing a stranger sees: what this is, how it goes, and one thing to tap. */
export function Welcome({ onStart, onSetUp, onGetHelp }: Props) {
  const [askedForDemo, setAskedForDemo] = useState(false)
  return (
    <Screen
      title={'A child who can’t speak is upset.\nFind out what’s wrong, one check at\u00a0a\u00a0time.'}
      band={APP_NAME} onGetHelp={onGetHelp}
    >
      <ol className="steps">
        <li>Rule out an emergency</li>
        <li>Do one check. Say if it helped</li>
        <li>Hand over. The next person sees what’s been tried</li>
      </ol>
      <div className="choices">
        <button type="button" className="main" onClick={onStart}>A child is upset now</button>
        <button type="button" onClick={() => setAskedForDemo(true)}>Try it with Maya, a made-up child</button>
        {/* The demo needs its own database first, so nothing in it can reach a real record. */}
        <p role="status">{askedForDemo && 'Maya’s demo isn’t ready yet.'}</p>
      </div>
      <button type="button" className="plain" onClick={onSetUp}>Set up a child’s page first</button>
      <p className="quiet">NextCheck doesn’t diagnose. If you’re worried, get medical help.</p>
    </Screen>
  )
}
