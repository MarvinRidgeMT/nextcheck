import type { GetHelp } from 'engine'
import { useLayoutEffect } from 'react'
import { showCheck } from './Screen'

const TEXT: Record<NonNullable<GetHelp>, string> = {
  time: 'It has been 30 minutes.',
  other: 'The cause may be something this list doesn’t cover.',
  empty: 'Every check has been tried or is being done.',
}

/** The search stays open: this points to the plan, it doesn't replace the check. */
export function HelpBanner({ reason, onOpen }: { reason: GetHelp; onOpen: () => void }) {
  // It can come up while a check is on the screen, and must not come up out of sight.
  useLayoutEffect(() => {
    if (reason !== null) showCheck()
  }, [reason])
  if (reason === null) return null
  return (
    <section className="banner" role="status">
      <p><strong>{TEXT[reason]}</strong> It’s time to get help. You can keep checking too.</p>
      <button type="button" onClick={onOpen}>See the family’s plan</button>
    </section>
  )
}
