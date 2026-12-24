import { Screen } from './Screen'

export function Home({ onStart }: { onStart: () => void }) {
  return (
    <Screen
      title="NextCheck"
      actions={<button type="button" className="main huge" onClick={onStart}>Something’s wrong</button>}
    >
      <p className="lead">For when someone who can’t speak is upset, and you don’t know why.</p>
      <p>You get one thing to check at a time, and the reason for it. It works with no signal.</p>
      <p className="quiet">NextCheck does not diagnose. If you are worried, get medical help.</p>
    </Screen>
  )
}
