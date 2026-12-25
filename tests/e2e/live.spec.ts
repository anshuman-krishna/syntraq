import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserContext, Page, Route } from '@playwright/test'
import { addDays, weekStart } from '../../shared/time'
import { expect, openDemo, saysItMayBeOld, test, visit } from './fixtures'

// the same person on another device, so the page only hears of it from the server
async function addShift(page: Page, origin: string, when: 'today' | 'next saturday' = 'today') {
  const { date: today } = await (await page.request.get('/api/today')).json() as { date: string }
  const date = when === 'today' ? today : addDays(weekStart(today), 12)
  const crew = await (await page.request.get('/api/crew')).json() as { id: string, name: string }[]
  const employeeId = crew.find(person => person.name === 'Wes Okafor')!.id
  const reply = await page.request.post('/api/shifts', { headers: { origin }, data: { employeeId, date, startTime: '01:15', endTime: '02:15' } })
  expect(reply.status()).toBe(200)
}
const added = (page: Page) => page.locator('.shift:visible', { hasText: '01:15-02:15' })
const loaded = (page: Page) => expect(page.locator('.shift:visible').first()).toBeVisible()

const BROKEN: [string, (route: Route) => Promise<unknown>, number][] = [
  ['drops', route => route.abort('connectionfailed'), 0],
  ['is refused, as while a server restarts', route => route.fulfill({ status: 429 }), 5_000],
  ['is dead without anyone saying so', () => new Promise(() => {}), 70_000],
]
for (const [how, answer, wait] of BROKEN) {
  test(`when the live connection ${how}, the board catches up afterwards`, async ({ page, baseURL }) => {
    await page.clock.install()
    await openDemo(page)
    let broken = true
    await page.route('**/api/live', route => broken ? answer(route) : route.continue())
    await visit(page, '/roster')
    await loaded(page)
    await addShift(page, baseURL!)
    broken = false
    await page.clock.fastForward(wait)
    // firefox takes five seconds before it tries again by itself
    await expect(added(page)).toBeVisible({ timeout: 12_000 })
  })
}

// a proxy that saves up the whole answer before passing it on looks like this
test('a live connection that never gets an answer is mentioned', async ({ page }) => {
  await page.clock.install()
  await openDemo(page)
  await page.route('**/api/live', () => new Promise(() => {}))
  await visit(page, '/roster')
  await loaded(page)
  await page.clock.fastForward(70_000)
  await saysItMayBeOld(page)
})

test('a board that can\'t be refreshed stays, says so, and catches up', async ({ page, baseURL }) => {
  await page.clock.install()
  await openDemo(page)
  await visit(page, '/roster')
  await loaded(page)
  await page.route(/\/api\/roster\?/, route => route.fulfill({ status: 429 }))
  await addShift(page, baseURL!)
  await saysItMayBeOld(page)
  await loaded(page)
  await page.unrouteAll()
  await page.clock.fastForward(5_000)
  await expect(added(page)).toBeVisible()
  await expect(page.getByText('may be out of date')).toHaveCount(0)
})

test('chat fills in what was said while it was cut off, however many tries that takes', async ({ page, baseURL }) => {
  await page.clock.install()
  await openDemo(page)
  let broken = true
  await page.route('**/api/live', route => broken ? route.abort('connectionfailed') : route.continue())
  await visit(page, '/chat')
  await expect(page.getByText('who has room?')).toBeVisible()
  await page.request.post('/api/messages', { headers: { origin: baseURL! }, data: { channelId: 'dispatch', content: 'said into the gap' } })
  await saysItMayBeOld(page)
  let refused = 0
  await page.route(/\/api\/messages\?/, (route) => {
    refused++
    return route.fulfill({ status: 429 })
  })
  broken = false
  // $fetch repeats a request once by itself, so the third is the page asking again
  await expect(async () => {
    await page.clock.fastForward(5_000)
    expect(refused).toBeGreaterThan(2)
  }).toPass()
  await expect(page.getByText('who has room?')).toBeVisible()
  await page.unroute(/\/api\/messages\?/)
  await page.clock.fastForward(5_000)
  await expect(page.getByText('said into the gap')).toBeVisible()
  await expect(page.getByText('who has room?')).toHaveCount(1)
  await expect(page.getByText('may be out of date')).toHaveCount(0)
})

// to a test browser every page is being looked at, so switching tabs is played out
const pretendTabs = (context: BrowserContext) => context.addInitScript(() => {
  Object.defineProperty(document, 'hidden', { get: () => document.documentElement.dataset.away === 'yes' })
})
const look = (tab: Page, away: 'yes' | 'no') => tab.evaluate((value) => {
  document.documentElement.dataset.away = value
  document.dispatchEvent(new Event('visibilitychange'))
}, away)

// over plain http a browser has six connections for a server, and every tab holds one to listen on
test('any number of tabs can be open, and one that was away catches up', async ({ page, context, baseURL }) => {
  await openDemo(page)
  await pretendTabs(context)
  await visit(page, '/roster')
  await loaded(page)
  let last = page
  for (let n = 0; n < 6; n++) {
    await look(last, 'yes')
    last = await context.newPage()
    await visit(last, '/roster')
    await loaded(last)
  }
  await addShift(page, baseURL!)
  await expect(added(last)).toBeVisible()
  await look(last, 'yes')
  await expect(added(page)).toHaveCount(0)
  await look(page, 'no')
  await expect(added(page)).toBeVisible()
})

test('signing out takes the tabs along that nobody is looking at', async ({ page, context }) => {
  await openDemo(page)
  await pretendTabs(context)
  const other = await context.newPage()
  await visit(other, '/roster')
  await loaded(other)
  await look(other, 'yes')
  await page.getByRole('button', { name: 'sign out' }).click()
  await page.waitForURL('**/login')
  await other.waitForURL('**/login')
})

test('a change made while history is open shows once it is closed', async ({ page, baseURL }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'roster', exact: true }).click()
  await page.getByRole('button', { name: 'later' }).click()
  await expect(page.getByText('next week')).toBeVisible()
  await page.getByRole('button', { name: 'history' }).click()
  await expect(page.getByRole('region', { name: 'history of this week' })).toBeVisible()
  await addShift(page, baseURL!, 'next saturday')
  // long enough for the page to hear of it and leave the past alone
  await page.waitForTimeout(600)
  await expect(added(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'history' }).click()
  await expect(added(page)).toBeVisible()
})

test('the board is up to date after a visit to another page', async ({ page, baseURL }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'roster', exact: true }).click()
  await loaded(page)
  await page.getByRole('link', { name: 'chat', exact: true }).click()
  await expect(page.getByText('who has room?')).toBeVisible()
  await addShift(page, baseURL!)
  await page.getByRole('link', { name: 'roster', exact: true }).click()
  await expect(added(page)).toBeVisible()
})

test.describe('a server that is replaced', () => {
  const port = Number(process.env.E2E_PORT ?? '4323') + 1 + Number(process.env.TEST_PARALLEL_INDEX ?? '0')
  const origin = `http://localhost:${port}`
  const database = join(tmpdir(), `syntraq-e2e-${port}-${Date.now()}.sqlite`)
  const servers: ChildProcess[] = []
  test.use({ baseURL: origin })
  test.afterEach(() => servers.forEach(server => server.kill('SIGKILL')))

  async function start() {
    const server = spawn(process.execPath, ['.output/server/index.mjs'], {
      stdio: 'ignore',
      env: {
        ...process.env, PORT: String(port), DATABASE_URL: `file:${database}`, NUXT_PUBLIC_APP_URL: origin,
        AUTH_SECRET: 'only-used-by-the-end-to-end-tests-0000', DEMO_MODE: 'true', TRUSTED_PROXIES: '1',
      },
    })
    servers.push(server)
    await expect.poll(() => fetch(`${origin}/api/health`).then(reply => reply.ok, () => false)).toBe(true)
    return server
  }

  test('stops right away, and open boards carry on with the next one', async ({ page }) => {
    const old = await start()
    await openDemo(page)
    const stream = page.waitForResponse('**/api/live')
    await visit(page, '/roster')
    await stream
    await loaded(page)
    const stopped = once(old, 'exit')
    const asked = Date.now()
    old.kill('SIGTERM')
    await stopped
    expect(Date.now() - asked).toBeLessThan(3000)

    await start()
    await addShift(page, origin)
    await expect(added(page)).toBeVisible({ timeout: 10_000 })
  })
})
