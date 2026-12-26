import type { Choice } from './Pick'

interface Props {
  question: string
  /** Something that helps to answer it. */
  hint?: string | undefined
  choices: Choice[]
  /** An empty string when nothing is picked, which means "don't know". */
  value: string
  onPick: (value: string) => void
}

/** One question with its answers to tap. Tapping a picked one again takes it back. */
export function Choose({ question, hint, choices, value, onPick }: Props) {
  return (
    <div className="field" role="group" aria-label={question}>
      <span aria-hidden="true">{question}</span>
      {hint && <p className="quiet">{hint}</p>}
      <div className="picks">
        {choices.map(([choice, label]) => (
          <button
            key={choice} type="button" className="choice" aria-pressed={value === choice}
            onClick={() => onPick(value === choice ? '' : choice)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
