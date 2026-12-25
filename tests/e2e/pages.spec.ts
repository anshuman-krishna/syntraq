import { expect, openDemo, signIn, test, visit } from './fixtures'

const EVERYONE = ['/today', '/roster', '/crew', '/fleet', '/checklists', '/approvals', '/chat', '/settings/account', '/settings/notifications']
const PAGES = {
  marcus: EVERYONE,
  hana: [...EVERYONE, '/reports'],
  dana: [...EVERYONE, '/reports', '/settings/company', '/settings/team', '/settings/integrations', '/settings/billing', '/settings/activity'],
}

// the fixture fails the test if any of them logs an error
for (const who of ['marcus', 'hana', 'dana'] as const) {
  test(`every page ${who} can open loads cleanly`, async ({ page }) => {
    await signIn(page, who)
    for (const path of PAGES[who]) {
      const settled = page.waitForResponse(reply => reply.url().includes('/api/') && !reply.url().endsWith('/api/live'))
      await visit(page, path)
      await settled
      await expect(page).toHaveURL(path)
      await expect(page.locator('main h1, main h2').first()).toBeVisible()
      await expect(page.getByRole('button', { name: 'try again' })).toHaveCount(0)
    }
  })
}

test('a long email wraps before it reaches the form beside it', async ({ page }) => {
  await openDemo(page)
  await visit(page, '/settings/account')
  const over = await page.locator('section').getByText('dana@harrowcreek-').evaluate((el) => {
    el.textContent = `${'dana'.repeat(12)}@harrowcreek.example`
    return el.scrollWidth - el.clientWidth
  })
  expect(over).toBe(0)
})

test('what is typed while a message is on its way stays', async ({ page }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'chat', exact: true }).click()
  const box = page.getByLabel('message to dispatch')
  const arrived = async () => {
    const { messages } = await (await page.request.get('/api/messages?channelId=dispatch')).json() as { messages: { content: string }[] }
    return messages.slice(-2).map(message => message.content)
  }
  let arrive!: () => void
  const line = new Promise<void>(done => arrive = done)
  await page.route('**/api/messages', async (route) => {
    await line
    await route.continue()
  })
  await box.fill('truck 5 is back')
  await box.press('Enter')
  await box.pressSequentially('needs washing')
  await box.press('Enter')
  await box.pressSequentially('no hur')
  arrive()
  await expect.poll(arrived).toEqual(['truck 5 is back', 'needs washing'])
  await expect(box).toHaveValue('no hur')

  // and nothing is lost when it doesn't get through
  await page.route('**/api/messages', route => route.fulfill({ status: 400 }))
  await box.press('Enter')
  await expect(page.getByRole('log')).not.toContainText('no hur')
  await expect(box).toHaveValue('no hur')
})

test('a message shows up on the other person\'s screen', async ({ page, browser }) => {
  await signIn(page, 'dana')
  await visit(page, '/chat')
  const other = await browser.newPage()
  await signIn(other, 'hana')
  await visit(other, '/chat')
  await expect(other.getByText('who has room?')).toBeVisible()
  const text = `Truck 7 is back from the shop, ${Date.now()}`
  await page.getByLabel('message to dispatch').fill(text)
  await page.keyboard.press('Enter')
  await expect(other.getByText(text)).toBeVisible()
  await other.close()
})
