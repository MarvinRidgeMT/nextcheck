export type Choice = [value: string, label: string]

export const upTo = (from: number, to: number, label: (n: number) => string): Choice[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [String(from + i), label(from + i)])
export const hours = (n: number) => `${n} hour${n === 1 ? '' : 's'}`

export const HOURS_SLEPT: Choice[] = [['0.5', 'Less than an hour'], ...upTo(1, 14, hours)]
export const YES_NO: Choice[] = [['yes', 'Yes'], ['no', 'No']]

interface Props {
  label: string
  choices: Choice[]
  value: string
  onPick: (value: string) => void
  /** What an empty answer is called. */
  unknown?: string
}

/** One question with a list to pick from. Leaving it alone means "don't know". */
export function Pick({ label, choices, value, onPick, unknown = 'Don’t know' }: Props) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(event) => onPick(event.target.value)}>
        <option value="">{unknown}</option>
        {choices.map(([choice, text]) => <option key={choice} value={choice}>{text}</option>)}
      </select>
    </label>
  )
}
