import type { Page } from '@playwright/test'
import { drag, expect, openDemo, test, visit } from './fixtures'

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

test('history steps back through the week', async ({ page }) => {
  const marcus = cell(page, 'Marcus Oyelaran', 1).locator('[data-shift]')
  await expect(marcus).toHaveCount(2)
  await page.getByRole('button', { name: 'history' }).click()
  const bar = page.getByRole('region', { name: 'history of this week' })
  await bar.getByRole('button', { name: 'one change back' }).click()
  await expect(marcus).toHaveCount(1)
  await bar.getByRole('button', { name: 'back to now' }).click()
  await expect(marcus).toHaveCount(2)
})
