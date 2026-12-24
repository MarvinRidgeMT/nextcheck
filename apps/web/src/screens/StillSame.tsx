import { Screen } from './Screen'

interface Props {
  busy: boolean
  onNew: () => void
  onSame: () => void
  onGetHelp: () => void
}

/** Shown when a search was left open for hours. Both answers ask about the emergency signs again. */
export function StillSame({ busy, onNew, onSame, onGetHelp }: Props) {
  return (
    <Screen
      title="Is this a new upset?" onGetHelp={onGetHelp}
      actions={(
        <>
          <button type="button" className="main" disabled={busy} onClick={onNew}>Yes, start again</button>
          <button type="button" onClick={onSame}>No, it’s the same one</button>
        </>
      )}
    >
      <p>The last search was left open for more than 2 hours. What was true then may have changed.</p>
    </Screen>
  )
}
