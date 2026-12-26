import { CAUSES, type Daily } from 'engine'
import type { State } from 'log'
import type { ReactNode } from 'react'
import { confirmedIn, upsetsIn } from '../history'
import { shortName } from '../profile'
import { CHECKS } from '../words'
import { PhoneEntry } from './GetHelp'
import { hours } from './Pick'
import { Screen } from './Screen'

interface Props { state: State; onEdit: () => void; onBack: () => void; onGetHelp: () => void }

/** Everything a new caregiver needs to know about this person, on one screen. */
export function Normal({ state, onEdit, onBack, onGetHelp }: Props) {
  const { profile } = state
  const { plan, phones = [] } = profile
  const name = shortName(profile)
  const isEmpty = Object.keys(profile).length === 0
  return (
    <Screen
      title={aboutTitle(name)} onGetHelp={onGetHelp}
      actions={(
        <div className="answers">
          <button type="button" onClick={onBack}>Back</button>
          <button type="button" className={isEmpty ? 'main' : undefined} onClick={onEdit}>{isEmpty ? 'Fill this in' : 'Change'}</button>
        </div>
      )}
    >
      {isEmpty && <p className="lead">Ask the person who knows them best to fill this in. It takes about 10 minutes.</p>}
      <Part title="When they’re in pain" items={profile.pain} />
      <Part title="When they’re upset" items={profile.upset} />
      <Part title="When they’re happy" items={profile.happy} />
      <Part title="What helps" items={profile.helps} />
      <Part title="What may have caused trouble before" items={troubleBefore(state)} />
      <Part title="A usual day" items={usualDay(profile.usual)} />
      <Part title="The family’s plan" items={plan || phones.length > 0 ? [] : undefined}>
        {plan && <p className="plan">{plan}</p>}
        {phones.map((entry) => <PhoneEntry key={entry} entry={entry} />)}
      </Part>
    </Screen>
  )
}

function Part({ title, items = [], children }: { title: string; items?: string[] | undefined; children?: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {items.length > 0 && <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>}
      {items.length === 0 && !hasContent(children) && <p className="quiet">Not filled in yet.</p>}
      {children}
    </section>
  )
}

const hasContent = (children: ReactNode): boolean => [children].flat(2).some(Boolean)

/** What this page is called, here and on the buttons that open it. */
export const aboutTitle = (name: string): string => `About ${name || 'them'}`

/** What the family said, and what they stayed calm after since then. */
export function troubleBefore({ profile, episodes }: State): string[] {
  const confirmed = confirmedIn(upsetsIn(episodes))
  return CAUSES.flatMap((cause) => {
    const times = confirmed.filter((one) => one.cause === cause).length
    if (times > 0) return [`${CHECKS[cause].name} (calm after this ${times === 1 ? 'once' : `${times} times`})`]
    return profile.pastCauses?.includes(cause) ? [CHECKS[cause].name] : []
  })
}

export function usualDay(usual?: Daily): string[] {
  const { sleepHours, ate, drank, stool } = usual ?? {}
  return [
    ...(sleepHours === undefined ? [] : [`Sleeps ${sleepHours < 1 ? 'less than an hour' : `about ${hours(sleepHours)}`} a night`]),
    ...(ate === undefined ? [] : [ate ? 'Eats every day' : 'Doesn’t eat every day']),
    ...(drank === undefined ? [] : [drank ? 'Drinks every day' : 'Doesn’t drink every day']),
    ...(stool === undefined ? [] : [stool ? 'Poops every day' : 'Doesn’t poop every day']),
  ]
}
