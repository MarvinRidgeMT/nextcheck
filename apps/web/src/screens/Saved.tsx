import { useEffect, useRef, useState } from 'react'

/** Says "Saved." when `count` goes up. The button that was tapped is gone by then, so focus moves here. */
export function Saved({ count }: { count: number }) {
  const [before] = useState(count)
  const note = useRef<HTMLParagraphElement>(null)
  const isNew = count > before
  useEffect(() => {
    if (isNew) note.current?.focus()
  }, [isNew, count])
  return <p ref={note} role="status" tabIndex={-1} className="quiet screen-only">{isNew && 'Saved.'}</p>
}
