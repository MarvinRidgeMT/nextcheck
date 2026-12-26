import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { isDemo } from '../demo'
import { createInvite } from '../sync'
import { Screen } from './Screen'
import { SHARE } from './Sharing'

type Progress = { name: 'making' } | { name: 'failed' } | { name: 'ready'; link: string; code: string }

interface Props { onDone: () => void; onGetHelp: () => void }

/** Lets one more phone into this record, with a code to scan or a link to send. The demo only says how it works. */
export function Invite(props: Props) {
  return isDemo ? <SharingIsOff {...props} /> : <MakeInvite {...props} />
}

function SharingIsOff({ onDone, onGetHelp }: Props) {
  return (
    <Screen
      title={SHARE} onGetHelp={onGetHelp}
      actions={<button type="button" className="main" onClick={onDone}>Done</button>}
    >
      <p className="lead">Sharing is off in the demo.</p>
      <p>With a real child, this shows a code for the other phone to scan. Then both phones see what’s been tried.</p>
    </Screen>
  )
}

function MakeInvite({ onDone, onGetHelp }: Props) {
  const [progress, setProgress] = useState<Progress>({ name: 'making' })
  const [attempt, setAttempt] = useState(1)

  useEffect(() => {
    let isCurrent = true
    setProgress({ name: 'making' })
    makeInvite().then(
      (ready) => { if (isCurrent) setProgress(ready) },
      (error: unknown) => {
        console.error(error)
        if (isCurrent) setProgress({ name: 'failed' })
      },
    )
    return () => { isCurrent = false }
  }, [attempt])

  const again = () => setAttempt(attempt + 1)
  return (
    <Screen
      title={SHARE} onGetHelp={onGetHelp}
      actions={<button type="button" className="main" onClick={onDone}>Done</button>}
    >
      {progress.name === 'making' && <p role="status">Making a code…</p>}
      {progress.name === 'failed' && (
        <>
          <p role="alert" className="error">Couldn’t make a code. Adding a phone needs the internet. The checks still work without it.</p>
          <button type="button" onClick={again}>Try again</button>
        </>
      )}
      {progress.name === 'ready' && (
        <>
          <p>Open the camera on the other phone and point it at this code. It lets them read this record, so only share it with someone you trust.</p>
          <img className="code" src={progress.code} alt="Code to scan with the other phone" />
          <p>The code and the link work once, for 10 minutes.</p>
          <SendLink link={progress.link} />
          <button type="button" className="plain" onClick={again}>Make a new code</button>
        </>
      )}
    </Screen>
  )
}

async function makeInvite(): Promise<Progress> {
  const link = await createInvite()
  return { name: 'ready', link, code: await QRCode.toDataURL(link, { width: 640, margin: 3 }) }
}

function SendLink({ link }: { link: string }) {
  const [said, setSaid] = useState('')
  const canShare = 'share' in navigator

  async function send() {
    try {
      if (canShare) return await navigator.share({ title: 'Join on NextCheck', url: link })
      await navigator.clipboard.writeText(link)
      setSaid('Copied.')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return // they closed the share sheet
      console.error(error)
      setSaid('That didn’t work. Press and hold the link to copy it.')
    }
  }
  return (
    <>
      <label className="field">
        Link
        <input readOnly value={link} onFocus={(event) => event.target.select()} />
      </label>
      <button type="button" onClick={send}>{canShare ? 'Send the link' : 'Copy the link'}</button>
      <p role="status">{said}</p>
    </>
  )
}
