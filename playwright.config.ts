import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// drives the production build, on a database made and seeded for this run:
// npm run build && npm run test:e2e
const port = process.env.E2E_PORT ?? '4323'
const baseURL = `http://localhost:${port}`
const serverLog = process.env.E2E_SERVER_LOG = join(tmpdir(), `syntraq-e2e-${port}.log`)

// the county on the front page moves only where there is a graphics chip, otherwise it is still
// pictures. chrome without a window has to be told to use the one of a mac
const chip = process.platform === 'darwin' ? { launchOptions: { args: ['--use-angle=metal'] } } : {}
const viewport = { width: 1440, height: 900 }
const phones = ['**/phone.spec.ts', '**/front.spec.ts']

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  globalTeardown: './tests/e2e/serverLog.ts',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport, ...chip }, testIgnore: '**/phone.spec.ts' },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport }, testIgnore: '**/phone.spec.ts' },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport }, testIgnore: '**/phone.spec.ts' },
    { name: 'phone', use: { ...devices['Pixel 7'], ...chip }, testMatch: phones },
    { name: 'iphone', use: devices['iPhone 15'], testMatch: phones },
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
