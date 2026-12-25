import { randomInt } from 'node:crypto'
import { expect, test as base, type ConsoleMessage, type Locator, type Page } from '@playwright/test'

export { expect }

// what browsers say about a page that has nothing to do with it
const NOT_OURS = new RegExp([
  '^Failed to load resource', // refusals are part of the app
  'GPU stall due to ReadPixels', // measuring how fast it draws
  'software WebGL', // drawing without a graphics chip
  'Failed to create WebGL context', // firefox, which doesn't even try
  'WebGL context was lost', // which one of the tests does on purpose
  'classified as a bounce tracker', // firefox, about localhost
  'scroll-linked positioning effect', // firefox, about the signs over the trucks
  'not cross-origin isolated because', // safari, about a header nobody here needs
  'Layout was forced before the page', // firefox, when a test looks at a page this early
  'establish a connection to the server at \\S+/api/live', // firefox, when a test cuts the line
  'Refused to apply a stylesheet', // safari, about what playwright does for a screenshot
  // firefox and safari, when a test leaves a page that is still loading. a script that is really
  // missing is reported to the server, and serverLog.ts finds it there
  '(?:Loading failed for the|error loading dynamically imported) module',
  'Importing a module script failed',
  'it left with its page',
].join('|'))

// firefox only says that it was an object, not which one
const wordsOf = async (message: ConsoleMessage) => message.text().includes('JSHandle@')
  ? (await Promise.all(message.args().map(one => one.evaluate(String).catch(() => 'it left with its page')))).join(' ')
  : message.text()

export const test = base.extend<{ quiet: undefined }>({
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` }),

  // a script error, a blocked resource or a 500 fails whatever test it happens in
  quiet: [async ({ page }, use) => {
    const said: Promise<string>[] = []
    page.on('pageerror', error => said.push(Promise.resolve(error.message)))
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) said.push(wordsOf(message))
    })
    page.on('response', (response) => {
      if (response.status() >= 500) said.push(Promise.resolve(`${response.status()} from ${response.url()}`))
    })
    await use(undefined)
    expect((await Promise.all(said)).filter(text => !NOT_OURS.test(text))).toEqual([])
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

// picks a shift up and holds it there
export async function hold(page: Page, from: Locator, to: Locator) {
  const start = (await from.boundingBox())!
  const end = (await to.boundingBox())!
  await page.mouse.move(start.x + 30, start.y + 10)
  await page.mouse.down()
  await page.mouse.move(end.x + Math.min(end.width / 2, 60), end.y + 14, { steps: 6 })
}
export async function drag(page: Page, from: Locator, to: Locator) {
  await hold(page, from, to)
  await page.mouse.up()
}
