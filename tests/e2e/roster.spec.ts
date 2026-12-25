import type { Page } from '@playwright/test'
import { addDays, weekStart } from '../../shared/time'
import { drag, expect, hold, openDemo, test, visit } from './fixtures'

test.beforeEach(async ({ page }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'roster', exact: true }).click()
  // the shifts of next week are the same whatever day this runs
  await page.getByRole('button', { name: 'later' }).click()
  await expect(page.getByText('next week')).toBeVisible()
})

const cell = (page: Page, name: string, day: number) =>
  page.locator('[data-board] tr', { has: page.getByRole('rowheader', { name }) }).locator('[data-cell]').nth(day)

test('a shift dragged to another day stays there until it is undone', async ({ page }) => {
  const monday = cell(page, 'Jo Haverkamp', 0).locator('[data-shift]')
  const tuesday = cell(page, 'Jo Haverkamp', 1).locator('[data-shift]')
  await expect(monday).toHaveCount(0)
  await drag(page, tuesday, cell(page, 'Jo Haverkamp', 0))
  await expect(monday).toContainText('08:00-16:30')
  await expect(tuesday).toHaveCount(0)
  // the board shows a move at once, and says when it is saved
  await expect(page.getByText('Jo Haverkamp: Mon')).toBeVisible()

  await visit(page, '/roster')
  await page.getByRole('button', { name: 'later' }).click()
  await expect(monday).toContainText('Truck 3')
  await drag(page, monday, cell(page, 'Jo Haverkamp', 1))
  await expect(tuesday).toHaveCount(1)
  await page.getByRole('button', { name: 'undo' }).first().click()
  await expect(monday).toHaveCount(1)
  await expect(tuesday).toHaveCount(0)
})

test('a drop that would put someone in two places is refused', async ({ page }) => {
  await drag(page, cell(page, 'Ray Castellanos', 0).locator('[data-shift]'), cell(page, 'Priya Raman', 0))
  await expect(page.getByText('not moved. Priya Raman has two shifts at once')).toBeVisible()
  await expect(cell(page, 'Ray Castellanos', 0).locator('[data-shift]')).toHaveCount(1)
  await expect(cell(page, 'Priya Raman', 0).locator('[data-shift]')).toHaveCount(1)
})

test('what a move breaks is in sight while the shift is held, on a low window too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  const says = page.getByRole('status').filter({ hasText: 'Priya Raman has two shifts at once' })
  await hold(page, cell(page, 'Ray Castellanos', 0).locator('[data-shift]'), cell(page, 'Priya Raman', 0))
  await expect(says).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(says).toHaveCount(0)
  await expect(cell(page, 'Ray Castellanos', 0).locator('[data-shift]')).toHaveCount(1)
})

test('the board works from the keyboard', async ({ page }) => {
  const monday = cell(page, 'Jo Haverkamp', 0).locator('[data-shift]')
  await cell(page, 'Jo Haverkamp', 1).locator('[data-shift]').focus()
  await page.keyboard.down('Alt')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.up('Alt')
  await expect(monday).toBeFocused()
  await expect(page.getByText('Jo Haverkamp: Mon')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(monday).not.toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(cell(page, 'Jo Haverkamp', 1).locator('[data-shift]')).toHaveCount(1)
  await expect(monday).toHaveCount(0)
})

test('the form says what a shift would break before it is saved', async ({ page }) => {
  await page.getByRole('button', { name: 'add shift' }).click()
  const form = page.getByRole('region', { name: 'new shift' })
  await form.getByLabel('who').selectOption({ label: 'Jo Haverkamp, driver' })
  await form.getByLabel('vehicle').selectOption({ label: 'Truck 7' })
  await expect(form.getByText('Truck 7 is booked twice')).toBeVisible()
  await form.getByRole('button', { name: 'add shift' }).click()
  await expect(form.getByRole('alert')).toContainText('Truck 7 is booked twice')
  await form.getByLabel('vehicle').selectOption({ label: 'Truck 3' })
  await form.getByRole('button', { name: 'add shift' }).click()
  await expect(page.getByText('Jo Haverkamp is on')).toBeVisible()
  await expect(cell(page, 'Jo Haverkamp', 0).locator('[data-shift]')).toHaveCount(1)
})

test('an open form tells what someone else did to the shift, and keeps what was typed', async ({ page, baseURL }) => {
  const shift = cell(page, 'Jo Haverkamp', 1).locator('[data-shift]')
  const path = `/api/shifts/${await shift.getAttribute('data-shift')}`
  // the same account on another computer
  const elsewhere = { headers: { origin: baseURL! } }
  await shift.click()
  const form = page.getByRole('region', { name: 'shift', exact: true })
  await form.getByLabel('from').fill('09:00')

  expect((await page.request.patch(path, { ...elsewhere, data: { version: 1, startTime: '07:00', vehicleId: null } })).status()).toBe(200)
  await expect(form.getByRole('status')).toContainText('changed Jo Haverkamp\'s shift from 08:00-16:30 to 07:00-16:30')
  await expect(form.getByRole('status')).toContainText('saving puts it in place of that')
  await expect(form.getByLabel('from')).toHaveValue('09:00')
  await expect(form.getByLabel('vehicle')).toHaveValue('none')
  await form.getByRole('button', { name: 'save' }).click()
  await expect(form).toHaveCount(0)
  await expect(shift).toContainText('09:00-16:30')
  await expect(shift).not.toContainText('Truck 3')

  await shift.click()
  expect((await page.request.delete(path, elsewhere)).status()).toBe(200)
  await expect(form.getByRole('status')).toContainText('it was deleted or moved to another week')
  await expect(form.getByRole('button', { name: 'save' })).toHaveCount(0)
})

test('a save that crosses someone else\'s is refused, and shows theirs', async ({ page, baseURL }) => {
  const shift = cell(page, 'Jo Haverkamp', 1).locator('[data-shift]')
  const path = `/api/shifts/${await shift.getAttribute('data-shift')}`
  // this board hears nothing until it saves
  await page.route('**/api/live', route => route.abort('connectionfailed'))
  await visit(page, '/roster')
  await page.getByRole('button', { name: 'later' }).click()
  await shift.click()
  const form = page.getByRole('region', { name: 'shift', exact: true })
  await form.getByLabel('from').fill('09:00')
  expect((await page.request.patch(path, { headers: { origin: baseURL! }, data: { version: 1, startTime: '07:00' } })).status()).toBe(200)
  await form.getByRole('button', { name: 'save' }).click()
  await expect(form.getByRole('alert')).toContainText('someone changed this shift while you had it open')
  await expect(form.getByRole('status')).toContainText('to 07:00-16:30')
  await expect(shift).toContainText('07:00-16:30')
  await form.getByRole('button', { name: 'save' }).click()
  await expect(shift).toContainText('09:00-16:30')
})

test('a save that is refused after going on to the next shift isn\'t kept quiet', async ({ page, baseURL }) => {
  const shift = cell(page, 'Jo Haverkamp', 1).locator('[data-shift]')
  const path = `/api/shifts/${await shift.getAttribute('data-shift')}`
  const form = page.getByRole('region', { name: 'shift', exact: true })
  const crew = form.getByLabel('who').locator('option:checked')
  // a slow line, and someone else who is quicker
  let arrive!: () => void
  const line = new Promise<void>(done => arrive = done)
  await page.route(`**${path}`, async (route) => {
    await line
    await route.continue()
  })
  await shift.click()
  await form.getByLabel('from').fill('09:00')
  await form.getByRole('button', { name: 'save' }).click()
  expect((await page.request.patch(path, { headers: { origin: baseURL! }, data: { version: 1, startTime: '07:00' } })).status()).toBe(200)
  await cell(page, 'Aisha Farouk', 1).locator('[data-shift]').click()
  await expect(crew).toHaveText('Aisha Farouk, driver')
  arrive()
  await expect(page.getByText('not saved: Jo Haverkamp, Tue')).toBeVisible()
  // the form that is open now has nothing to do with it
  await expect(crew).toHaveText('Aisha Farouk, driver')
  await expect(form.getByRole('alert')).toHaveCount(0)
})

test('a night that began last week opens in the week it belongs to', async ({ page, baseURL }) => {
  const { date } = await (await page.request.get('/api/today')).json() as { date: string }
  const crew = await (await page.request.get('/api/crew')).json() as { id: string, name: string }[]
  const night = { employeeId: crew.find(person => person.name === 'Ellie Byrne')!.id, date: addDays(weekStart(date), 6), startTime: '22:00', endTime: '05:00' }
  expect((await page.request.post('/api/shifts', { headers: { origin: baseURL! }, data: night })).status()).toBe(200)
  await page.locator('[data-board] thead button').first().click()
  await page.locator('[data-board] [data-shift]', { hasText: '22:00-05:00' }).click()
  await expect(page.getByRole('region', { name: 'shift', exact: true }).getByLabel('date')).toHaveValue(night.date)
  await page.getByRole('button', { name: 'week', exact: true }).click()
  await expect(page.getByText('this week', { exact: true })).toBeVisible()
  // a week that was really loaded, not the one day that hangs over into the next
  await expect(cell(page, 'Aisha Farouk', 0).locator('[data-shift]')).toHaveCount(1)
})

test('history steps back through the week', async ({ page }) => {
  const marcus = cell(page, 'Marcus Oyelaran', 1).locator('[data-shift]')
  await expect(marcus).toHaveCount(2)
  await page.getByRole('button', { name: 'history' }).click()
  const bar = page.getByRole('region', { name: 'history of this week' })
  await expect(bar.getByText('nothing in it can be changed')).toBeInViewport({ ratio: 1 })
  // what was wrong at each point is said next to the board, and goes with the change that caused it
  const problems = page.getByRole('region', { name: 'problems' })
  const twoAtOnce = problems.getByText('Marcus Oyelaran has two shifts at once')
  await expect(twoAtOnce).toBeVisible()
  await bar.getByRole('button', { name: 'one change back' }).click()
  await expect(marcus).toHaveCount(1)
  await expect(twoAtOnce).toHaveCount(0)
  await expect(bar).toContainText(/moved Ellie Byrne's shift from Sun \d+ \w+ to Sat \d+ \w+, \d+ h ago/)
  await bar.getByRole('slider').press('Home')
  await expect(problems).toHaveText('no problems at this point')
  await expect(page.locator('[data-board] [data-shift]')).toHaveCount(0)
  await bar.getByRole('button', { name: 'back to now' }).click()
  await expect(marcus).toHaveCount(2)
  await expect(problems.getByRole('heading')).toContainText('this week')
})

test('the past fills the page the same way the present does', async ({ page }) => {
  const right = (name: string) => page.locator(name).evaluate(element => Math.round(element.getBoundingClientRect().right))
  const board = await right('[data-board]')
  const list = await right('section[aria-label="problems"]')
  await page.getByRole('button', { name: 'history' }).click()
  const bar = page.getByRole('region', { name: 'history of this week' })
  await expect(bar).toBeVisible()
  expect([await right('[data-board]'), await right('section[aria-label="problems"]')]).toEqual([board, list])
  await bar.getByRole('slider').press('Home')
  await expect(page.locator('[data-board] [data-shift]')).toHaveCount(0)
  expect([await right('[data-board]'), await right('section[aria-label="problems"]')]).toEqual([board, list])
})

test('a change someone steps to is in sight, with the bar still over the board', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 })
  await page.getByRole('button', { name: 'history' }).click()
  const bar = page.getByRole('region', { name: 'history of this week' })
  const changed = page.locator('[data-board] [data-changed]')
  const seen = async () => {
    await expect(changed).toBeInViewport({ ratio: 1 })
    await expect(bar).toBeInViewport({ ratio: 1 })
    const [above, shift] = [await bar.boundingBox(), await changed.boundingBox()]
    expect(shift!.y).toBeGreaterThanOrEqual(above!.y + above!.height)
  }
  // these are in rows far apart, further than a window this low can show at once
  for (const step of [58, 10, 57, 1]) {
    await bar.getByRole('slider').fill(String(step))
    await expect(bar.getByText(`${step} of 58`)).toBeVisible()
    await seen()
  }
  // the day view goes to the day as well
  await page.getByRole('button', { name: 'day', exact: true }).click()
  await bar.getByRole('button', { name: 'one change on' }).click()
  await seen()
})
