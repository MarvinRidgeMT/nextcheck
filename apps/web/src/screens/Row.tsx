import { ChevronRight, type LucideIcon } from 'lucide-react'

interface Props { icon: LucideIcon; title: string; line?: string; onClick: () => void }

/** One line of a list that opens another screen. */
export function Row({ icon: Icon, title, line, onClick }: Props) {
  return (
    <li>
      <button type="button" className="row" onClick={onClick}>
        <Icon />
        <span><strong>{title}</strong>{line && <> <span className="quiet">{line}</span></>}</span>
        <ChevronRight />
      </button>
    </li>
  )
}
