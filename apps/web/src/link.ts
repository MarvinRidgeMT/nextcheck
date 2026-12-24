/** What a phone needs to join a shared record. */
export interface Invitation { circleId: string; invite: string; key: string }

/** As strict as the check on events, or a phone could join a circle it can't save to. */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const LINK = new RegExp(`^#join=(${UUID})\\.([\\w-]{20,200})\\.([\\w-]{43})$`)

/** Everything secret goes after the #, because browsers don't send that part to servers. */
export function linkFor(origin: string, { circleId, invite, key }: Invitation): string {
  return `${origin}/#join=${circleId}.${invite}.${key}`
}

/** Reads the part of an address from the # on. Null if it isn't a whole invite link. */
export function readLink(hash: string): Invitation | null {
  const [, circleId, invite, key] = LINK.exec(hash) ?? []
  return circleId && invite && key ? { circleId, invite, key } : null
}
