// Runs the benchmark: `pnpm --filter sim bench` (seed 2, the reported one, saved for the Lab page).
// `pnpm --filter sim bench 1` runs the tuning seed and only prints it.
import { writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { createViteServer } from 'vitest/node'

const REPORTED_SEED = 2
const EPISODES = 8000
const WRONGNESS = [0, 0.4, 0.8]
const OUTPUT = fileURLToPath(new URL('../../apps/web/public/sim.json', import.meta.url))
const ASSUMPTIONS = [
  'Every number is simulated. How common each cause is, how long checks take and how often they work are our guesses, not patient data.',
  'The simulated world uses the same guesses the app ships with. "Wrongness" is how far the app\'s copy of them was knocked off.',
  'People see the same facts and pain signs as the app, plus a clue in the behaviour: right about 40% of the time when the cause is on the list, and random 20% of the time. The app never gets that clue.',
  'The second caregiver reads the behaviour afresh, so two people get two chances at a right clue.',
  'The time to get help is almost always the 30-minute limit, not the app noticing that the cause is not on its list.',
  'The order people fall back on is a good one: close to the best order under these guesses. That makes them hard to beat.',
  'The app user always does the first check offered. Answering the app\'s questions takes no time.',
  'A second look at the same cause is as likely to work as the first.',
  'Nobody is ever unable to try a check, and once something helps, it stays helped.',
  'In 15% of episodes the cause is not on the list, so nobody can fix it.',
]

/** Loads the TypeScript source, so this runs the engine that ships. */
async function loadSim() {
  const server = await createViteServer({
    root: fileURLToPath(new URL('.', import.meta.url)), configFile: false, logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  return { ...(await server.ssrLoadModule('/src/run.ts')), close: () => server.close() }
}

function playInWorker(job) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: job })
    worker.once('message', resolve)
    worker.once('error', reject)
  })
}

async function main() {
  const seed = Number(process.argv[2] ?? REPORTED_SEED)
  if (!Number.isInteger(seed)) throw new Error('The seed must be a whole number')
  const perJob = Math.ceil(EPISODES / Math.max(1, Math.floor(availableParallelism() / WRONGNESS.length)))
  const jobs = WRONGNESS.flatMap((wrongness) =>
    Array.from({ length: Math.ceil(EPISODES / perJob) }, (_, i) => (
      { opts: { episodes: EPISODES, wrongness, seed }, from: i * perJob, to: Math.min(EPISODES, (i + 1) * perJob) })))
  const parts = await Promise.all(jobs.map(playInWorker))
  const { toRows, close } = await loadSim()
  const rows = WRONGNESS.flatMap((wrongness) => toRows(
    { episodes: EPISODES, wrongness, seed },
    parts.filter((_, i) => jobs[i].opts.wrongness === wrongness).flat(),
  ))
  await close()
  // The people's rows are the same at every wrongness, so keep them once.
  const results = rows.filter((row, i) => row.wrongness !== null || i < rows.length / WRONGNESS.length)
  console.table(results)
  if (seed !== REPORTED_SEED) return
  writeFileSync(OUTPUT, `${JSON.stringify({ simulated: true, seed, episodes: EPISODES, assumptions: ASSUMPTIONS, rows: results }, null, 2)}\n`)
  console.log(`Saved to ${OUTPUT}`)
}

if (isMainThread) await main()
else {
  const { playAll, close } = await loadSim()
  parentPort.postMessage(playAll(workerData.opts, workerData.from, workerData.to))
  await close()
}
