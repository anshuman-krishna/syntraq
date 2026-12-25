import { randomUUID } from 'node:crypto'
import { expect, openDemo, signIn, test, visit } from './fixtures'

test('the board on the front page answers for real', async ({ page }) => {
  await visit(page, '/')
  const status = page.getByRole('status').first()
  await expect(status).toContainText('no problems')
  const board = page.locator('[data-board]')
  const bar = (await board.locator('[data-shift]', { hasText: '05:30-13:30' }).boundingBox())!
  const priya = (await board.locator('[data-row="priya"]').boundingBox())!
  await page.mouse.move(bar.x + 60, bar.y + 10)
  await page.mouse.down()
  await page.mouse.move(bar.x + 60, priya.y + 14, { steps: 5 })
  await expect(status).toContainText('Priya Raman has two shifts at once')
  await page.mouse.up()
  await expect(status).toContainText('put back')
  await expect(board.locator('[data-row="ray"] [data-shift]')).toHaveCount(2)
})

test('a visitor gets a company of their own to try', async ({ page }) => {
  await openDemo(page)
  await expect(page.getByText('sample company, yours for 24 hours')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'to sort out by' })).toBeVisible()
  await expect(page.locator('section[aria-labelledby="problems"] li')).toHaveCount(5)
})

test('signing in goes back to the page that was asked for, and signing out ends it', async ({ page }) => {
  await visit(page, '/fleet')
  await expect(page).toHaveURL('/login?next=/fleet')
  await page.getByLabel('email').fill('dana@harrowcreek.example')
  await page.getByLabel('password').fill('not her password')
  await page.getByRole('button', { name: 'sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  await signIn(page, 'dana', '/login?next=/fleet')
  await expect(page).toHaveURL('/fleet')
  await page.getByRole('button', { name: 'sign out' }).click()
  await expect(page).toHaveURL('/login')
  await visit(page, '/fleet')
  await expect(page).toHaveURL('/login?next=/fleet')
})

test('a browser that won\'t keep the cookie is told, not sent in a circle', async ({ page, baseURL }) => {
  // what a browser does with a cookie meant for https on a page without it
  await page.route(/\/api\/(auth\/login|demo)$/, async (route) => {
    const response = await route.fetch({ headers: { ...route.request().headers(), origin: baseURL! } })
    const { 'set-cookie': _, ...headers } = response.headers()
    // fetching it here put the cookie in the jar already
    await page.context().clearCookies()
    await route.fulfill({ response, headers })
  })
  await visit(page, '/login')
  await page.getByLabel('email').fill('dana@harrowcreek.example')
  await page.getByLabel('password').fill('harrow-creek-demo')
  await page.getByRole('button', { name: 'sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('didn\'t keep the sign-in cookie')
  await visit(page, '/')
  await page.getByRole('button', { name: 'open a sample company' }).click()
  await expect(page.getByRole('alert')).toContainText('didn\'t keep the sign-in cookie')
})

test('a link can\'t put its own words on the sign-in or account page', async ({ page }) => {
  const lure = encodeURIComponent('your account is locked, call 555 0100')
  await visit(page, `/login?error=${lure}`)
  await expect(page.getByRole('alert')).toHaveText('that sign-in didn\'t work. try again')
  await expect(page.getByText('555 0100')).toHaveCount(0)
  await visit(page, '/login?error=taken')
  await expect(page.getByRole('alert')).toContainText('there\'s already an account for that address')

  await signIn(page, 'dana')
  await visit(page, `/settings/account?error=${lure}`)
  await expect(page.getByRole('alert')).toHaveText('nothing was connected. that sign-in didn\'t work. try again')
  await expect(page.getByText('555 0100')).toHaveCount(0)
})

test('nobody is told to wait for a mail that is never sent', async ({ page }) => {
  await visit(page, '/login')
  await page.getByRole('link', { name: 'forgot your password?' }).click()
  await expect(page.getByText('this server isn\'t set up to send mail')).toBeVisible()
  await expect(page.getByRole('button', { name: 'send me a link' })).toHaveCount(0)
})

test('the plan page waits for stripe instead of believing the address', async ({ page }) => {
  await page.clock.install()
  await signIn(page, 'dana')
  // stripe isn't set up on the test server, so there is nothing to say
  await visit(page, '/settings/billing?paid=1')
  await expect(page.getByText('payments aren\'t set up on this server')).toBeVisible()
  await expect(page.locator('main [role=status]')).toHaveCount(0)

  let paid = false
  await page.route('**/api/billing', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...await response.json() as object, enabled: true, paid, current: paid ? 'pln-003' : 'pln-001' } })
  })
  await visit(page, '/settings/billing?paid=1')
  const status = page.locator('main [role=status]')
  await expect(status).toContainText('stripe hasn\'t confirmed a payment yet')
  paid = true
  await page.clock.fastForward(4000)
  await expect(status).toHaveText('you\'re on the enterprise plan now.')
})

test('a new company starts with three things to do', async ({ page }) => {
  await visit(page, '/register')
  await page.getByLabel('company').fill('North Pit Haulage')
  await page.getByLabel('your name').fill('Ines Duarte')
  await page.getByLabel('email').fill(`ines-${randomUUID()}@northpit.example`)
  await page.getByLabel('password').fill('ten characters or more')
  await page.getByRole('button', { name: 'create the company' }).click()
  await expect(page.getByRole('heading', { name: 'three things and you can roster' })).toBeVisible()
  await page.getByRole('link', { name: 'add the people on your crew' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test.describe('in alberta', () => {
  test.use({ timezoneId: 'America/Edmonton' })

  test('a company still on utc is asked for its time zone', async ({ page, baseURL }) => {
    await page.request.post('/api/auth/register', {
      headers: { origin: baseURL! },
      data: { companyName: 'Old Yard', name: 'Per Holm', email: `per-${randomUUID()}@oldyard.example`, password: 'ten characters or more', timezone: 'UTC' },
    })
    await visit(page, '/today')
    const prompt = page.getByText('this company is on UTC and your clock is on America/Edmonton')
    await prompt.getByRole('link', { name: 'set the time zone' }).click()
    await page.getByLabel('time zone').selectOption('America/Edmonton')
    await page.getByRole('button', { name: 'save' }).click()
    await expect(page.getByText('saved', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'today', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'three things and you can roster' })).toBeVisible()
    await expect(prompt).toHaveCount(0)
  })
})

test('v1 addresses lead somewhere', async ({ request }) => {
  for (const [from, to] of Object.entries({
    '/dashboard': '/today', '/dispatch': '/roster?rows=vehicles', '/maintenance': '/fleet', '/workflows': '/checklists', '/integrations': '/settings/integrations',
    '/audit': '/settings/activity', '/billing': '/settings/billing', '/pricing': '/#plans',
  })) {
    const reply = await request.get(from, { maxRedirects: 0 })
    expect([from, reply.status(), reply.headers().location]).toEqual([from, 301, to])
  }
})
