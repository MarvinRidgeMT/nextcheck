import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { isDemo } from '../demo'

export const APP_NAME = 'NextCheck'

/** Whose record is open, and whether the last answer could not be saved. The same on every screen. */
export const OpenRecord = createContext({ name: '', saveFailed: false })

interface Props {
  /** Leave it out when the screen has its own `Title` further down. */
  title?: string
  /** Read out with the title, in smaller letters. */
  note?: string
  /** What the band says instead of a name, while there is nobody's record to show. */
  band?: string | undefined
  /** An emergency screen, so the band is red. */
  isAlert?: boolean
  onGetHelp?: () => void
  /** Buttons that stay at the bottom, within reach of a thumb. */
  actions?: ReactNode
  children?: ReactNode
}

/** Every screen: the band that says whose record this is and how to get help, then the title. */
export function Screen({ title, note, band, isAlert = false, onGetHelp, actions, children }: Props) {
  const { name, saveFailed } = useContext(OpenRecord)
  return (
    <>
      <div className="head">
        <header className={isAlert ? 'band alert' : 'band'}>
          <p className="who">{band ?? (name || 'No name yet')}</p>
          {onGetHelp && <button type="button" className="help" onClick={onGetHelp}>Get help</button>}
        </header>
        {isDemo && <p className="demo">Maya is made up. <a href="/">Leave the demo</a></p>}
        {saveFailed && (
          <p role="alert" className="error save-error">
            This phone couldn’t save that. Try again. If you are worried, don’t wait: get help.
          </p>
        )}
      </div>
      <main>
        {title !== undefined && <Title note={note}>{title}</Title>}
        {children}
        {actions && <div className="actions">{actions}</div>}
      </main>
    </>
  )
}

/** Starts the screen at the top and takes focus, so a screen reader reads it out. */
export function Title({ children, note }: { children: string; note?: string | undefined }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
    showCheck()
  }, [children])
  return <h1 ref={heading} tabIndex={-1}>{children}{note && <> <span className="note">{note}</span></>}</h1>
}

/**
 * A long list of tried checks can push the next one off the screen. Scrolls down just far enough to show it.
 * When it is taller than the screen, what matters more stays in sight: the note that it is time to get help,
 * or the last thing tried, so it's clear what changed.
 */
export function showCheck(): void {
  const check = document.querySelector<HTMLElement>('.now')
  if (!check) return
  scrollTo(0, 0)
  const find = (selector: string) => document.querySelector<HTMLElement>(selector)
  const actions = find('.actions')
  const bottom = Math.min(actions?.getBoundingClientRect().top ?? innerHeight, innerHeight)
  const first = find('.search .banner') ?? (actions ? null : find('.trail li:last-child')) ?? check
  // Offsets, not what is drawn right now, because the check may still be sliding into place.
  const past = check.offsetTop + check.offsetHeight - bottom
  // On a short screen in the demo only the band stays in place, and `.head` has no height.
  const head = find('.head')?.offsetHeight || find('.band')?.offsetHeight || 0
  if (past > 0) scrollTo(0, Math.min(past, first.offsetTop - head))
}
