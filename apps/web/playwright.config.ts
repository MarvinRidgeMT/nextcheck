import { defineConfig, devices } from '@playwright/test'

// Set E2E_URL to run the same tests against a version that is already running.
const runningUrl = process.env.E2E_URL

// Runs against the built app, because offline mode only exists in a build.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  timeout: 15_000,
  use: { baseURL: runningUrl ?? 'http://localhost:4173' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: runningUrl
    ? undefined
    : { command: 'pnpm build && pnpm preview --port 4173 --strictPort', url: 'http://localhost:4173' },
})
