import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: { name: 'NextCheck', short_name: 'NextCheck', display: 'standalone', start_url: '/' },
    }),
  ],
  test: { include: ['src/**/*.test.{ts,tsx}'] },
})
