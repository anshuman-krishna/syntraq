import { randomInt } from 'node:crypto'
import { expect, test as base, type Locator, type Page } from '@playwright/test'

export { expect }

export const test = base.extend<{ quiet: undefined }>({
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` }),

  // a script error, a blocked resource or a 500 fails whatever test it happens in.
  // refusals with a 4xx are part of the app and chrome logs those too.
  quiet: [async ({ page }, use) => {
    const complaints: string[] = []
    page.on('pageerror', error => complaints.push(error.message))
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type()) && !message.text().startsWith('Failed to load resource')) complaints.push(message.text())
    })
    page.on('response', (response) => {
      if (response.status() >= 500) complaints.push(`${response.status()} from ${response.url()}`)
    })
    await use(undefined)
    expect(complaints).toEqual([])
  }, { auto: true }],
})

// a page arrives finished, but nothing on it answers until its scripts have taken over
export async function visit(page: Page, path: string) {
  await page.goto(path)
  await page.waitForFunction(() => (window as unknown as { useNuxtApp?: () => { isHydrating: boolean } }).useNuxtApp?.().isHydrating === false)
}

export async function signIn(page: Page, who: 'dana' | 'hana' | 'marcus', to = '/login') {
  await visit(page, to)
  await page.getByLabel('email').fill(`${who}@harrowcreek.example`)
  await page.getByLabel('password').fill('harrow-creek-demo')
  await page.getByRole('button', { name: 'sign in', exact: true }).click()
  await expect(page.getByLabel('email')).toBeHidden()
}

// the page keeps quiet about the first few seconds, so its clock is moved on until it speaks up
export async function saysItMayBeOld(page: Page) {
  await expect(async () => {
    await page.clock.fastForward(5_000)
    await expect(page.getByText('may be out of date')).toBeVisible({ timeout: 200 })
  }).toPass()
}

// a company of its own, so tests can move the same shifts without meeting
export async function openDemo(page: Page) {
  await visit(page, '/')
  await page.getByRole('button', { name: 'open a sample company' }).click()
  await page.waitForURL('**/today')
}

export async function drag(page: Page, from: Locator, to: Locator) {
  const start = (await from.boundingBox())!
  const end = (await to.boundingBox())!
  await page.mouse.move(start.x + 30, start.y + 10)
  await page.mouse.down()
  await page.mouse.move(end.x + Math.min(end.width / 2, 60), end.y + 14, { steps: 6 })
  await page.mouse.up()
}
