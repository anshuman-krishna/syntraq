import { expect, signIn, test } from './fixtures'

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
      await page.goto(path)
      await settled
      await expect(page).toHaveURL(path)
      await expect(page.locator('main h1, main h2').first()).toBeVisible()
      await expect(page.getByRole('button', { name: 'try again' })).toHaveCount(0)
    }
  })
}

test('a message shows up on the other person\'s screen', async ({ page, browser }) => {
  await signIn(page, 'dana')
  await page.goto('/chat')
  const other = await browser.newPage()
  await signIn(other, 'hana')
  await other.goto('/chat')
  await expect(other.getByText('who has room?')).toBeVisible()
  await page.getByLabel('message to dispatch').fill('Truck 7 is back from the shop')
  await page.keyboard.press('Enter')
  await expect(other.getByText('Truck 7 is back from the shop')).toBeVisible()
  await other.close()
})
