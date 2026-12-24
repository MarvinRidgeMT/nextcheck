import type { Calm } from '../search'
import { CHECKS } from '../words'
import { HelpBanner } from './HelpBanner'
import { Screen } from './Screen'

interface Props {
  view: Calm
  now: number
  busy: boolean
  onAnswer: (stillCalm: boolean) => void
  onGetHelp: () => void
}

/** "Helped" isn't believed until they have stayed calm for 10 minutes. */
export function StillCalm({ view, now, busy, onAnswer, onGetHelp }: Props) {
  const names = view.causes.map((cause) => CHECKS[cause].name).join(', ')
  const banner = <HelpBanner reason={view.getHelp} onOpen={onGetHelp} />
  if (view.due) {
    return (
      <Screen
        title="Still calm?" onGetHelp={onGetHelp}
        actions={(
          <div className="answers">
            <button type="button" className="main" disabled={busy} onClick={() => onAnswer(true)}>Yes, still calm</button>
            <button type="button" disabled={busy} onClick={() => onAnswer(false)}>No, upset again</button>
          </div>
        )}
      >
        {banner}
        <p>What helped: {names}.</p>
      </Screen>
    )
  }
  const minutes = Math.ceil((view.askAt - now) / 60_000)
  return (
    <Screen
      title="Good. Now wait 10 minutes." onGetHelp={onGetHelp}
      actions={<button type="button" disabled={busy} onClick={() => onAnswer(false)}>They’re upset again</button>}
    >
      {banner}
      <p>What helped: {names}.</p>
      <p>Sometimes calm doesn’t last. Come back in {minutes} minute{minutes === 1 ? '' : 's'} and we’ll ask if they are still calm.</p>
    </Screen>
  )
}
