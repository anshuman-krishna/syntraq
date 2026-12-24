import { expect, signIn, test, visit } from './fixtures'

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
