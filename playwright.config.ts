import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// drives the production build, on a database made and seeded for this run:
// npm run build && npm run test:e2e
const port = process.env.E2E_PORT ?? '4323'
const baseURL = `http://localhost:${port}`
const serverLog = process.env.E2E_SERVER_LOG = join(tmpdir(), `syntraq-e2e-${port}.log`)

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  globalTeardown: './tests/e2e/serverLog.ts',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: '**/phone.spec.ts' },
    { name: 'phone', use: devices['Pixel 7'], testMatch: '**/phone.spec.ts' },
  ],
  webServer: {
    // node rather than npm start, which would read a .env with real keys in it
    command: `npx tsx server/db/seed.ts && node .output/server/index.mjs 2> "${serverLog}"`,
    url: `${baseURL}/api/health`,
    env: {
      PORT: port,
      DATABASE_URL: `file:${join(tmpdir(), `syntraq-e2e-${process.pid}.sqlite`)}`,
      AUTH_SECRET: 'only-used-by-the-end-to-end-tests-0000',
      NUXT_PUBLIC_APP_URL: baseURL,
      DEMO_MODE: 'true',
      // each test says it comes from its own address, so they don't use up each other's limits
      TRUSTED_PROXIES: '1',
    },
  },
})
