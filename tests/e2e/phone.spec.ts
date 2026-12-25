import { expect, openDemo, saysItMayBeOld, signIn, test, visit } from './fixtures'

test('a slow connection doesn\'t lose what was typed', async ({ page }) => {
  const scripts = Promise.withResolvers<null>()
  await page.route('**/_nuxt/*.js', async (route) => {
    await scripts.promise
    await route.continue()
  })
  await page.goto('/login', { waitUntil: 'commit' })
  await page.getByLabel('email').fill('marcus@harrowcreek.example')
  await page.getByLabel('password').fill('harrow-creek-demo')
  const button = page.getByRole('button', { name: 'sign in', exact: true })
  await expect(button).toBeDisabled()
  scripts.resolve(null)
  await button.tap()
  await expect(page).toHaveURL('/today')
})

test('someone on the crew starts and finishes their shift', async ({ page, browser, baseURL }) => {
  // the seed gives marcus nothing at weekends, so the office adds a shift that always covers now.
  // two phones may be at it at once, on one server
  const [startTime, endTime] = test.info().project.name === 'iphone' ? ['00:01', '23:58'] : ['00:00', '23:59']
  const office = await browser.newPage()
  await signIn(office, 'hana')
  const headers = { origin: baseURL! }
  const { date } = await (await office.request.get('/api/today')).json() as { date: string }
  const crew = await office.request.post('/api/crew', { headers, data: { name: 'Marcus, spare', role: 'operator', email: 'marcus@harrowcreek.example', hireDate: '2019-04-08' } })
  const { id } = await crew.json() as { id: string }
  await office.request.post('/api/shifts', { headers, data: { employeeId: id, date, startTime, endTime } })
  await office.close()

  await signIn(page, 'marcus')
  const shift = page.locator('section[aria-labelledby="mine"] li', { hasText: `${startTime}-${endTime}` })
  await shift.getByRole('button', { name: 'start my shift' }).tap()
  await shift.getByRole('button', { name: 'finish my shift' }).tap()
  await expect(shift).toHaveCount(0)
})

test('the crew see the roster but can\'t change it, and only their own problems', async ({ page }) => {
  await signIn(page, 'marcus')
  await page.getByRole('link', { name: 'roster', exact: true }).tap()
  await page.getByRole('button', { name: 'later' }).tap()
  await expect(page.getByText('next week')).toBeVisible()
  await expect(page.getByRole('button', { name: 'add shift' })).toHaveCount(0)
  const flagged = page.locator('.shift[data-level]:visible')
  await page.getByRole('button', { name: /^Tue/ }).tap()
  await expect(flagged).toHaveCount(2)
  await page.getByRole('button', { name: /^Fri/ }).tap()
  await expect(flagged).toHaveCount(0)

  await visit(page, '/settings/team')
  await expect(page).toHaveURL('/today')
})

test('a checklist can be put right until it is finished', async ({ page }) => {
  await signIn(page, 'marcus')
  await page.getByRole('link', { name: 'checklists', exact: true }).tap()
  await page.getByRole('listitem').filter({ hasText: 'End of day' }).getByRole('button', { name: 'fill in' }).tap()
  await page.getByLabel('vehicle').selectOption({ label: 'Hydrovac 11' })
  await page.getByRole('button', { name: 'start' }).tap()
  const pass = async (step: string) => {
    const button = page.getByRole('button', { name: `${step}: pass` })
    await button.tap()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  for (const step of ['Debris tank emptied', 'Fuel above half', 'Damage']) await pass(step)
  const finish = page.getByRole('button', { name: 'finish', exact: true })
  await expect(finish).toBeDisabled()
  await pass('Keys back on the board')
  await expect(finish).toBeEnabled()

  await page.getByRole('button', { name: 'Damage: fail' }).tap()
  await page.getByLabel('what\'s wrong').fill('scrape on the left rear')
  await page.getByRole('button', { name: 'save' }).tap()
  await expect(page.getByText('scrape on the left rear')).toBeVisible()
  await finish.tap()
  await expect(page.getByText('1 thing to fix')).toBeVisible()
})

test('a weak signal doesn\'t take a checklist off the screen', async ({ page }) => {
  await page.clock.install()
  await signIn(page, 'marcus')
  await page.getByRole('link', { name: 'checklists', exact: true }).tap()
  await page.getByRole('listitem').filter({ hasText: 'End of day' }).getByRole('button', { name: 'fill in' }).tap()
  await page.getByRole('button', { name: 'start' }).tap()
  const pass = page.getByRole('button', { name: 'Fuel above half: pass' })
  await expect(pass).toBeVisible()
  // the answer gets through, reading it back doesn't
  await page.route('**/api/checklists', route => route.abort('connectionfailed'))
  await pass.tap()
  await saysItMayBeOld(page)
  await expect(pass).toBeVisible()
  await page.unrouteAll()
  await page.clock.fastForward(5_000)
  await expect(pass).toHaveAttribute('aria-pressed', 'true')
})

test('the past on a phone shows the day of the change it talks about', async ({ page }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'roster', exact: true }).tap()
  await page.getByRole('button', { name: 'later' }).tap()
  await expect(page.getByText('next week')).toBeVisible()
  await page.getByRole('button', { name: 'history' }).tap()
  const bar = page.getByRole('region', { name: 'history of this week' })
  const changed = page.locator('li [data-changed]')
  await expect(bar).toContainText('rostered Marcus Oyelaran')
  await expect(changed).toContainText('Marcus Oyelaran')
  for (let step = 57; step > 50; step--) {
    await bar.getByRole('button', { name: 'one change back' }).tap()
    await expect(bar.getByText(`${step} of 58`)).toBeVisible()
    await expect(changed).toBeInViewport({ ratio: 1 })
    await expect(bar).toBeInViewport({ ratio: 1 })
    const [above, shift] = [await bar.boundingBox(), await changed.boundingBox()]
    expect(shift!.y).toBeGreaterThanOrEqual(above!.y + above!.height)
  }
})
