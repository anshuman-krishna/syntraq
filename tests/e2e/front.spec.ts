import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { CASES } from '../../app/county/sample'
import { contrastOf, cutOut } from './contrast'
import { expect, hold, test, visit } from './fixtures'

const scene = (page: Page) => page.locator('[data-scene]')
const sign = (page: Page, truck: string) => page.locator('.sign', { hasText: truck })
const section = (page: Page, name: string) => page.getByRole('region', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// until the county is there, or the page has made up its mind to do without
async function arrive(page: Page) {
  await visit(page, '/')
  await expect(scene(page)).not.toHaveAttribute('data-scene', 'waiting', { timeout: 20_000 })
  return await scene(page).getAttribute('data-scene')
}
const withoutWebgl = (page: Page) => page.addInitScript(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null })
})
async function withCounty(page: Page) {
  const shown = await arrive(page)
  test.skip(shown === 'none', 'this browser has no webgl here')
  return shown
}
async function goTo(page: Page, name: string) {
  await section(page, name).locator('[data-stop]').evaluate(sheet => sheet.scrollIntoView({ block: 'center', behavior: 'instant' }))
}
async function toTheTop(page: Page, minute: number) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  // on a phone the clock is further down, and scrolling lets go of it again
  await page.getByLabel('time of day').scrollIntoViewIfNeeded()
  await page.waitForTimeout(150)
  await page.getByLabel('time of day').fill(String(minute))
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the words can be read over the county, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await withCounty(page)
    for (const part of [0, 0.12, 0.25]) {
      await page.evaluate(share => scrollTo({ top: innerHeight * share, behavior: 'instant' }), part)
      await page.waitForTimeout(400)
      const words = await contrastOf(page, '[data-words] h1, [data-words] p, [data-words] span')
      if (part === 0) expect(words).toHaveLength(3)
      for (const { words: which, ratio } of words) expect(ratio, `${which}, ${part}`).toBeGreaterThan(4.5)
    }
  })
}

test('the trucks go by what is on the board', async ({ page }) => {
  await withCounty(page)
  await toTheTop(page, 540)
  await expect(sign(page, 'Hydrovac 11')).toContainText('Marcus, Aisha')
  await expect(sign(page, 'Hydrovac 12')).toContainText('Priya')
  await expect(sign(page, 'Truck 7')).toContainText('Ray')

  await goTo(page, 'Priya calls in sick')
  const sick = section(page, 'Priya calls in sick')
  await button(page, 'give it to Nadia').click()
  await expect(sick.getByRole('status')).toContainText('Nadia Haddad gets 9 h off')
  await toTheTop(page, 540)
  await expect(sign(page, 'Hydrovac 12')).toContainText('Nadia')
  await expect(sign(page, 'Hydrovac 12')).toHaveAttribute('data-level', 'warn')

  await goTo(page, 'Priya calls in sick')
  await button(page, 'let her start at 08:00').click()
  await expect(sick.getByRole('status')).toContainText('no problems')
  await expect(sick.getByRole('listitem')).toHaveCount(2)
  await toTheTop(page, 540)
  await expect(sign(page, 'Hydrovac 12')).not.toHaveAttribute('data-level')
  await expect(page.locator('[data-row="nadia"] [data-shift]')).toContainText('08:00-15:00')

  await goTo(page, 'Priya calls in sick')
  await button(page, 'undo').click()
  await button(page, 'undo').click()
  await expect(button(page, 'give it to Nadia')).toBeVisible()
  await expect(page.locator('[data-row="nadia"] [data-shift]')).toHaveCount(0)
})

test('every check can be tried on the truck at the trench', async ({ page }) => {
  const shown = await arrive(page)
  await goTo(page, 'what it says no to')
  const checks = section(page, 'what it says no to')
  const said = new Set<string>()
  for (const { what, blocks } of CASES) {
    const check = checks.getByRole('button', { name: what })
    await check.click()
    await expect(check).toHaveAttribute('aria-pressed', 'true')
    await expect(checks.getByRole('status')).toHaveClass(blocks ? /text-bad/ : /text-warn/)
    said.add(await checks.getByRole('status').innerText())
    if (shown !== 'none') await expect(sign(page, 'Hydrovac 11')).toHaveAttribute('data-level', blocks ? 'block' : 'warn')
  }
  expect(said.size).toBe(CASES.length)
  // it was only an attempt
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await expect(page.getByRole('status').first()).toContainText('no problems')
})

for (const [how, prepare] of [['', async () => {}], [', without webgl too', withoutWebgl]] as const) {
  test(`every section goes on from the ones before it${how}`, async ({ page }) => {
    await prepare(page)
    await arrive(page)
    await goTo(page, 'Priya calls in sick')
    await button(page, 'give it to Nadia').click()
    await button(page, 'let her start at 08:00').click()

    await goTo(page, 'a truck has to go in')
    const shop = section(page, 'a truck has to go in')
    await button(page, 'book Hydrovac 12 in').click()
    await expect(shop.getByRole('status')).toContainText('Hydrovac 12 is in the shop for a repair on Tue 10 Mar, and Ray is on it from 16:00')
    await button(page, 'give Ray Truck 7').click()
    await expect(shop.getByRole('status')).toContainText('no problems')
    await expect(page.locator('[data-row="ray"] [data-shift]').last()).toContainText('Truck 7')

    // it is six in the evening there
    await goTo(page, 'what payroll asks for')
    await expect(page.getByRole('row', { name: 'Nadia' })).toHaveText(/7\s*7\s*$/)
    await expect(page.getByRole('row', { name: 'Ray' })).toHaveText(/13\s*8\s*$/)
    // and other software would hear of it
    await expect(page.getByLabel('a webhook')).toContainText('"vehicleId": "t7"')
  })
}

test('what a move breaks is in sight while the shift is held, on a low window too', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 640 })
  await arrive(page)
  const morning = page.locator('[data-row="ray"] [data-shift]').first()
  await morning.evaluate(shift => scrollBy({ top: shift.getBoundingClientRect().bottom - innerHeight, behavior: 'instant' }))
  const says = page.locator('[data-board] + div').getByRole('status').filter({ hasText: 'Priya Raman has two shifts at once' })
  await hold(page, morning, page.locator('[data-row="priya"] [data-shift]'))
  await expect(says).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(says).toHaveCount(0)
})

test('a change that cannot be saved says why, right where it was asked for', async ({ page }) => {
  await arrive(page)
  await goTo(page, 'a truck has to go in')
  const shop = section(page, 'a truck has to go in')
  await button(page, 'book Hydrovac 12 in').click()
  await expect(button(page, 'give Ray Truck 7')).toBeVisible()
  // somebody else drives truck 7 in the evening
  await page.locator('[data-row="ray"] [data-shift="d"]').focus()
  await page.keyboard.down('Alt')
  for (let step = 0; step < 48; step += 1) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.up('Alt')
  await expect(page.locator('[data-row="nadia"] [data-shift]')).toContainText('17:')

  await goTo(page, 'a truck has to go in')
  await button(page, 'give Ray Truck 7').click()
  await expect(shop.getByRole('status')).toContainText('not saved. ')
  await expect(page.locator('[data-row="ray"] [data-shift]').last()).toContainText('Hydrovac 12')
  // and it doesn't stay there once something else has changed
  await button(page, 'Hydrovac 12 is booked in').click()
  await expect(shop.getByRole('status')).toBeEmpty()
})

test('the walk-round wants a word on what is wrong', async ({ page }) => {
  await arrive(page)
  await goTo(page, 'before anybody leaves')
  const trip = section(page, 'before anybody leaves')
  for (const step of ['Tires', 'Fluids', 'Brakes', 'Safety gear']) await button(page, `${step}: pass`).click()
  await expect(button(page, 'finish')).toBeDisabled()
  await button(page, 'Lights and signals: fail').click()
  await page.getByLabel('what\'s wrong').fill('left indicator is out')
  await button(page, 'save').click()
  await button(page, 'finish').click()
  await expect(trip.getByRole('status')).toContainText('finished. 1 thing to fix')
  await expect(trip).toContainText('left indicator is out')
})

test('the hours can be taken along as a file', async ({ page }) => {
  await arrive(page)
  await goTo(page, 'what payroll asks for')
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'export csv').click()])
  expect(file.suggestedFilename()).toBe('hours-2026-03-10-to-2026-03-10.csv')
  const lines = (await readFile(await file.path(), 'utf8')).split('\r\n')
  expect(lines).toHaveLength(6)
  expect(lines[1]).toMatch(/^"Ray Castellanos","driver",2,13,/)
})

test('the clock can be stopped, and set', async ({ page }) => {
  await page.addInitScript(() => {
    // on time, however busy the machine is
    const real = window.requestAnimationFrame.bind(window)
    let now = 0
    window.requestAnimationFrame = callback => real(() => callback((now += 16)))
  })
  test.skip(await withCounty(page) !== 'live', 'this browser shows still pictures here')
  const time = page.getByLabel('time of day')
  // with the board above it. further down the page the clock goes by what is being read
  await time.evaluate(one => scrollBy({ top: Math.max(0, one.getBoundingClientRect().bottom + 12 - innerHeight), behavior: 'instant' }))
  await expect.poll(async () => Number(await time.inputValue())).toBeGreaterThan(400)
  await button(page, 'stop').click()
  const stopped = await time.inputValue()
  await page.waitForTimeout(600)
  expect(await time.inputValue()).toBe(stopped)
  await time.fill('800')
  await page.waitForTimeout(300)
  expect(await time.inputValue()).toBe('800')
  await button(page, 'play').click()
  await expect.poll(async () => Number(await time.inputValue())).toBeGreaterThan(800)
})

test('no sign is half behind the words or a sheet', async ({ page }) => {
  await page.addInitScript(() => {
    // on a machine that needs half a second for a picture
    const real = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = callback => real(() => setTimeout(() => callback(performance.now()), scrollY > 0 ? 500 : 0))
  })
  await withCounty(page)
  const [height, all] = await page.evaluate(() => [innerHeight, document.documentElement.scrollHeight] as const)
  for (let top = 0; top < all - height; top += height / 3) {
    await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), top)
    await page.waitForTimeout(80)
    const behind = await page.evaluate(() => [...document.querySelectorAll('.sign:not([data-away]):not([data-empty]) .plate')].filter((plate) => {
      const sign = plate.getBoundingClientRect()
      return [...document.querySelectorAll('.panel, [data-words]')].some((sheet) => {
        const { left, right, top, bottom } = sheet.getBoundingClientRect()
        return sign.right > left && sign.left < right && sign.bottom > top && sign.top < bottom
      })
    }).map(plate => plate.textContent))
    expect(behind, `at ${top}`).toEqual([])
  }
})

test('nothing that lies on the picture cuts a hole in it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // the board is wider than this, so it scrolls
  await page.setViewportSize({ width: 390, height: 760 })
  await withCounty(page)
  for (const part of [0.42, 0.83]) {
    await page.evaluate(share => scrollTo({ top: innerHeight * share, behavior: 'instant' }), part)
    await page.waitForTimeout(900)
    expect(await cutOut(page), `at ${part}`).toBeLessThan(0.01)
  }
})

test('nothing sticks out at the side, on any screen', async ({ page }) => {
  await arrive(page)
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    expect(await sideways(page), `${width} by ${height}`).toBe(0)
  }
})

test('a browser that draws by itself gets still pictures', async ({ page }) => {
  await page.addInitScript(() => {
    // as it is without a graphics chip
    const canvas = HTMLCanvasElement.prototype
    const real = Reflect.get(canvas, 'getContext') as (this: unknown, ...all: unknown[]) => unknown
    Object.defineProperty(canvas, 'getContext', {
      value(this: HTMLCanvasElement, kind: string, wish?: WebGLContextAttributes) {
        return wish?.failIfMajorPerformanceCaveat ? null : real.call(this, kind, wish)
      },
    })
    Object.assign(window, { painted: 0 })
    const gl = window.WebGL2RenderingContext?.prototype
    const clear = gl && Reflect.get(gl, 'clear') as (this: unknown, bits: number) => void
    if (clear) {
      gl.clear = function (bits) {
        // once for the whole picture, and once more for its shadows
        if (bits & this.COLOR_BUFFER_BIT) (window as unknown as { painted: number }).painted += 1
        clear.call(this, bits)
      }
    }
  })
  expect(await withCounty(page)).toBe('still')
  // and they don't hold up the page: one is painted when it comes to rest, and none on the way
  const painted = () => page.evaluate(() => (window as unknown as { painted: number }).painted)
  const before = await painted()
  await page.evaluate(() => new Promise<void>((resolve) => {
    let step = 0
    let top = 0
    requestAnimationFrame(function next() {
      step += 1
      // slowly at first, and then in leaps on a machine that has its hands full
      if (step === 30) {
        window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 200)
        window.cancelAnimationFrame = id => clearTimeout(id)
      }
      scrollTo({ top: top += step < 30 ? 50 : 700, behavior: 'instant' })
      if (step < 37) requestAnimationFrame(next)
      else resolve()
    })
  }))
  // one or two at most, if it stalls for longer than that
  expect(await painted() - before).toBeLessThan(3)
  await expect.poll(painted).toBeGreaterThan(before)
  // nothing runs by itself, but the time can be set
  await expect(button(page, 'stop')).toHaveCount(0)
  await toTheTop(page, 960)
  await expect(sign(page, 'Hydrovac 12')).toContainText('Ray')
})

test('a device that turns out too slow gets still pictures as well', async ({ page }) => {
  await page.addInitScript(() => {
    // every frame comes 80 ms after the one before
    const real = window.requestAnimationFrame.bind(window)
    let now = 0
    window.requestAnimationFrame = callback => real(() => callback((now += 80)))
  })
  await withCounty(page)
  await expect(scene(page)).toHaveAttribute('data-scene', 'still', { timeout: 20_000 })
  await expect(button(page, 'stop')).toHaveCount(0)
})

test('whoever asked for less motion gets still pictures', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window)
    Object.assign(window, { asked: 0 })
    window.requestAnimationFrame = (callback) => {
      (window as unknown as { asked: number }).asked += 1
      return real(callback)
    }
  })
  expect(await withCounty(page)).toBe('still')
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked)
  const before = await asked()
  await goTo(page, 'what payroll asks for')
  await page.waitForTimeout(1000)
  expect(await asked() - before).toBeLessThan(5)
})

test('somebody who has had enough of the motion halfway gets still pictures too', async ({ page }) => {
  test.skip(await withCounty(page) !== 'live', 'this browser shows still pictures here')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(scene(page)).toHaveAttribute('data-scene', 'still')
})

test('without webgl it is a page like any other', async ({ page }) => {
  await withoutWebgl(page)
  expect(await arrive(page)).toBe('none')
  // no empty space where the county would be
  const gaps = await page.evaluate(() => {
    const sheets = [...document.querySelectorAll('[data-words], .panel')].map(sheet => sheet.getBoundingClientRect()).sort((a, b) => a.top - b.top)
    let end = sheets[0]!.bottom
    return sheets.slice(1).map((sheet) => {
      const gap = sheet.top - end
      end = Math.max(end, sheet.bottom)
      return gap
    })
  })
  expect(Math.max(...gaps)).toBeLessThan(80)
  await expect(page.getByLabel('time of day')).toHaveCount(0)
  await button(page, 'give it to Nadia').click()
  await expect(page.locator('[data-row="nadia"] [data-shift]')).toHaveCount(1)
})

test('when the browser takes the drawing away, the page goes on without it', async ({ page }) => {
  await withCounty(page)
  await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(scene(page)).toHaveAttribute('data-scene', 'none')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('[data-board]')).toBeVisible()
})

test('it can be read without scripts', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await page.goto(baseURL!)
  await expect(page.getByRole('heading', { name: 'what payroll asks for' })).toBeVisible()
  const { height } = (await page.locator('main').boundingBox())!
  expect(height).toBeLessThan(800 * 6)
  await context.close()
})
