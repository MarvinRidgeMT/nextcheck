import type { Change } from 'engine'

/** What has changed from this person's normal, if anything has. */
export function Different({ changes }: { changes: Change[] }) {
  return (
    <div role="status">
      {changes.length > 0 && (
        <section className="option">
          <h2>Something is different</h2>
          <ul>{changes.map(({ signal, text }) => <li key={signal}>{text}</li>)}</ul>
          <p>If you are worried, get medical help.</p>
        </section>
      )}
    </div>
  )
}
