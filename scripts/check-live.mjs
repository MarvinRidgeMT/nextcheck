// Checks a running NextCheck from the outside: page, added scripts, offline script, server,
// database and live socket. It sends made-up bytes, never health data.
// Usage: node scripts/check-live.mjs https://the-address
import { randomBytes, randomUUID } from 'node:crypto'

const WAIT_MS = 10_000
// Some hosts only add their own scripts to pages that a browser asks for.
const AS_A_BROWSER = { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Safari/604.1' }
const base = new URL(process.argv[2] ?? 'http://localhost:8000')
const at = (path) => new URL(path, base)

function check(ok, what) {
  if (!ok) throw new Error(`FAILED: ${what}`)
  console.log(`ok  ${what}`)
}

const get = (path, options) => fetch(at(path), { ...options, signal: AbortSignal.timeout(WAIT_MS) })

async function send(path, body, token) {
  const response = await get(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`FAILED: POST ${path} answered ${response.status}`)
  return response.json()
}

/** Whether Cloudflare hands out its own copy of a file it has just been asked for. */
const isKept = async (path) => (await get(path)).headers.get('cf-cache-status') === 'HIT'

/** Opens the live socket. `heads` waits for the next number the server sends. */
function listen(token) {
  const address = at('/live')
  address.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(address)
  const waiting = []
  const arrived = []
  socket.onopen = () => socket.send(JSON.stringify({ token }))
  socket.onmessage = ({ data }) => {
    const { head } = JSON.parse(data)
    const next = waiting.shift()
    if (next) next(head)
    else arrived.push(head)
  }
  const nextHead = () =>
    new Promise((resolve, reject) => {
      if (arrived.length > 0) return resolve(arrived.shift())
      const timer = setTimeout(() => reject(new Error('FAILED: the live socket stayed silent')), WAIT_MS)
      waiting.push((head) => (clearTimeout(timer), resolve(head)))
    })
  return { nextHead, close: () => socket.close() }
}

async function main() {
  const page = await get('/', { headers: AS_A_BROWSER })
  const html = await page.text()
  check(page.ok && html.includes('<title>NextCheck</title>'), 'the phone app opens')
  check(!/<script[^>]+src=["']?(https?:)?\/\//i.test(html), 'the host adds no script of its own')
  // A new address can't have been kept yet, so it shows the newest script.
  const offline = await get('/sw.js')
  const unseen = `/sw.js?check=${randomUUID()}`
  const newest = await get(unseen)
  check(offline.ok && newest.ok, 'the offline script is there')
  check((await offline.text()) === (await newest.text()), 'phones get the newest offline script')
  check(!(await isKept(unseen)), 'the host asks for the offline script again each time')
  check((await (await get('/health')).json()).ok === true, 'the server answers')

  const circleId = randomUUID()
  const deviceId = randomUUID()
  const { token } = await send('/circles', { circleId, deviceId })
  check(typeof token === 'string', 'the database saves a circle')

  const live = listen(token)
  try {
    check((await live.nextHead()) === 0, 'the live socket opens')
    const event = {
      id: randomUUID(),
      circleId,
      deviceId,
      clock: '000000000000000-00000-check',
      iv: randomBytes(12).toString('base64'),
      body: randomBytes(64).toString('base64'),
    }
    const started = performance.now()
    await send('/events', { events: [event] }, token)
    check((await live.nextHead()) === 1, `the live socket rings (${Math.round(performance.now() - started)} ms after sending)`)
    const { events } = await (await get('/events?after=0', { headers: { Authorization: `Bearer ${token}` } })).json()
    check(events.length === 1 && events[0].body === event.body, 'the event comes back unchanged')
  } finally {
    live.close()
  }
  console.log(`\nEverything works at ${base.origin}`)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
