import { expect, openDemo, test, visit } from './fixtures'

// browsers keep pages in memory for "back", which playwright turns off
test.use({ launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } })

test('on a shared computer, going back after signing out doesn\'t bring the board back', async ({ page, context }) => {
  await openDemo(page)
  await visit(page, '/roster')
  await expect(page.locator('.shift').first()).toBeVisible()
  await page.getByRole('button', { name: 'sign out' }).click()
  await expect(page).toHaveURL('/login')
  // out of reach of the server, whatever shows up now was kept by the browser
  await context.setOffline(true)
  await page.goBack({ timeout: 2000 }).catch(() => {})
  await expect(page.locator('.shift')).toHaveCount(0)
  await expect(page.getByText('sample company')).toHaveCount(0)
})
