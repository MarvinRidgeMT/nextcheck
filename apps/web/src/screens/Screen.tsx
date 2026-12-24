import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  title: string
  /** Small line above the title, beside "Get help". */
  label?: string
  onGetHelp?: () => void
  /** Buttons that stay at the bottom, within reach of a thumb. */
  actions?: ReactNode
  children?: ReactNode
}

/** Every screen: starts at the top and moves focus to its title, so a screen reader reads it out. */
export function Screen({ title, label, onGetHelp, actions, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [title])

  return (
    <main>
      <header>
        {onGetHelp && (
          <div className="top">
            <p className="label">{label}</p>
            <button type="button" className="help" onClick={onGetHelp}>Get help</button>
          </div>
        )}
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
      </header>
      {children}
      {actions && <div className="actions">{actions}</div>}
    </main>
  )
}
