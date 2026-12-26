import { UserPlus } from 'lucide-react'
import { useSharing, type Sharing as Status } from '../sync'
import { Row } from './Row'

export const SHARE = 'Share with another caregiver'

const PROBLEMS: Partial<Record<Status, string>> = {
  incomplete: 'Sharing is on, but some news from another phone couldn’t be read. Ask them what they tried.',
  behind: 'Can’t reach the shared record right now. This phone and the others may not match. It keeps trying.',
  removed: 'This phone was removed from the shared record. What you do here stays on this phone.',
}

/** Says when the other phones can't be trusted to match this one. Never put it where it can be hidden. */
export function SharingProblem() {
  return <p role="status" className="quiet">{PROBLEMS[useSharing()]}</p>
}

/** Lets another phone in. A phone that was removed can't. */
export function ShareRow({ onInvite }: { onInvite: () => void }) {
  const status = useSharing()
  if (status === 'removed') return null
  const line = status === 'on' ? 'Sharing is on. This phone is up to date.' : 'They see what’s been tried'
  return <Row icon={UserPlus} title={SHARE} line={line} onClick={onInvite} />
}
