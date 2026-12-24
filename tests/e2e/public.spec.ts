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

test('a new company starts with three things to do', async ({ page }) => {
  await visit(page, '/register')
  await page.getByLabel('company').fill('North Pit Haulage')
  await page.getByLabel('your name').fill('Ines Duarte')
  await page.getByLabel('email').fill('ines@northpit.example')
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
      data: { companyName: 'Old Yard', name: 'Per Holm', email: 'per@oldyard.example', password: 'ten characters or more', timezone: 'UTC' },
    })
    await visit(page, '/today')
    const prompt = page.getByText('this company is on UTC and your clock is on America/Edmonton')
    await prompt.getByRole('link', { name: 'set the time zone' }).click()
    await page.getByLabel('time zone').selectOption('America/Edmonton')
    await page.getByRole('button', { name: 'save' }).click()
    await expect(page.getByText('saved')).toBeVisible()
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
