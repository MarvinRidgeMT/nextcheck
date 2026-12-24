import { Screen } from './Screen'
import { Sharing } from './Sharing'

export function Home({ onStart, onInvite }: { onStart: () => void; onInvite: () => void }) {
  return (
    <Screen
      title="NextCheck"
      actions={<button type="button" className="main huge" onClick={onStart}>Something’s wrong</button>}
    >
      <p className="lead">For when someone who can’t speak is upset, and you don’t know why.</p>
      <p>You get one thing to check at a time, and the reason for it. It works with no signal.</p>
      <p className="quiet">NextCheck does not diagnose. If you are worried, get medical help.</p>
      <Sharing onInvite={onInvite} />
    </Screen>
  )
}
