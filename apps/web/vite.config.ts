import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// Live, the server and the app share one address. This does the same on a computer.
const api = process.env.API_URL ?? 'http://localhost:8000'
const calls = Object.fromEntries(['/circles', '/invites', '/join', '/events', '/devices'].map((path) => [path, api]))
const proxy = { ...calls, '/live': { target: api, ws: true } }

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { importScripts: ['takeover.js'], globPatterns: ['**/*.{js,css,html,json,woff2}'] }, // json: the Lab's results
      manifest: { name: 'NextCheck', short_name: 'NextCheck', display: 'standalone', start_url: '/' },
    }),
  ],
  test: { include: ['src/**/*.test.{ts,tsx}'] },
})
