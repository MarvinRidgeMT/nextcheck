import { defineConfig, devices } from '@playwright/test'

// Runs against the built app, because offline mode only exists in a build.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  timeout: 15_000,
  use: { baseURL: 'http://localhost:4173' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: { command: 'pnpm build && pnpm preview --port 4173 --strictPort', url: 'http://localhost:4173' },
})
