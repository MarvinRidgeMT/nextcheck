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
  webServer: runningUrl ? undefined : [
    {
      command: 'pnpm build && pnpm preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      env: { API_URL: 'http://localhost:48123' },
    },
    {
      // Its own database, because the server tests empty theirs.
      command: 'uv run uvicorn main:app --port 48123',
      cwd: '../api',
      url: 'http://localhost:48123/health',
      env: { DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'postgresql://localhost/nextcheck_e2e' },
    },
  ],
})
