import { useSharing, type Sharing as Status } from '../sync'

const STATUS: Record<Exclude<Status, 'off'>, string> = {
  on: 'Sharing is on. This phone is up to date.',
  incomplete: 'Sharing is on, but some news from another phone couldn’t be read. Ask them what they tried.',
  behind: 'Can’t reach the shared record right now. This phone and the others may not match. It keeps trying.',
  removed: 'This phone was removed from the shared record. What you do here stays on this phone.',
}

/** Says whether the other phones can be trusted to match this one, and lets another one in. */
export function Sharing({ onInvite }: { onInvite: () => void }) {
  const status = useSharing()
  return (
    <section>
      <p role="status" className="quiet">{status !== 'off' && STATUS[status]}</p>
      {status !== 'removed' && <button type="button" onClick={onInvite}>Add another phone</button>}
    </section>
  )
}
