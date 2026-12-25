import type { Page } from '@playwright/test'

export interface Worst {
  words: string
  ratio: number
}

type Edges = readonly [left: number, top: number, right: number, bottom: number]

// how much of the picture behind the page is different when nothing lies on it, apart from the
// places that were covered. only for pictures that stand still
export async function cutOut(page: Page): Promise<number> {
  const covered = await page.evaluate(() => [...document.querySelectorAll('.panel, header, [data-words], .plate')].map((one): Edges => {
    const { left, top, right, bottom } = one.getBoundingClientRect()
    return [left - 3, top - 3, right + 3, bottom + 20]
  }))
  const hide = (hidden: boolean) => page.evaluate((hidden) => {
    for (const { style } of document.querySelectorAll<HTMLElement>('main *, [data-stop], [data-stop] *, .sign')) style.visibility = hidden ? 'hidden' : ''
  }, hidden)
  const take = async () => (await page.screenshot({ type: 'png', caret: 'initial' })).toString('base64')
  const before = await take()
  await hide(true)
  await page.waitForTimeout(100)
  const after = await take()
  await hide(false)
  return page.evaluate(async ([pictures, covered]) => {
    const [one, other] = await Promise.all(pictures.map(async (picture) => {
      const image = new Image()
      image.src = `data:image/png;base64,${picture}`
      await image.decode()
      // in css pixels, which is fine enough for this
      const canvas = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight })
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      pen.drawImage(image, 0, 0, innerWidth, innerHeight)
      return pen.getImageData(0, 0, innerWidth, innerHeight).data
    })) as [Uint8ClampedArray, Uint8ClampedArray]
    let [seen, different] = [0, 0]
    for (let y = 1; y < innerHeight; y += 2) {
      for (let x = 1; x < innerWidth; x += 2) {
        if (covered.some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom)) continue
        const at = (y * innerWidth + x) * 4
        seen += 1
        if ([0, 1, 2, 3].reduce((sum, part) => sum + Math.abs(one[at + part]! - other[at + part]!), 0) > 24) different += 1
      }
    }
    return different / Math.max(1, seen)
  }, [[before, after], covered] as const)
}

// how well words stand out from whatever is behind them, a drawing for instance. axe only knows
// about colours in the stylesheet, so this takes a picture without the words and measures there.
export async function contrastOf(page: Page, selector: string): Promise<Worst[]> {
  // by hand, because the page doesn't take stylesheets from strangers
  const hide = (hidden: boolean) => page.evaluate(([selector, hidden]) => {
    for (const { style } of document.querySelectorAll<HTMLElement>(selector)) {
      for (const [name, value] of [['transition', 'none'], ['color', 'transparent']] as const) {
        if (hidden) style.setProperty(name, value, 'important')
        else style.removeProperty(name)
      }
    }
  }, [selector, hidden] as const)
  await hide(true)
  const picture = (await page.screenshot({ type: 'png', caret: 'initial' })).toString('base64')
  await hide(false)
  return page.evaluate(
    async ([selector, picture]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${picture}`
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      const channel = (value: number) =>
        value <= 10.31475 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4
      const light = (rgb: Uint8ClampedArray, at = 0) =>
        0.2126 * channel(rgb[at]!) + 0.7152 * channel(rgb[at + 1]!) + 0.0722 * channel(rgb[at + 2]!)
      const scale = image.width / innerWidth
      const found: { words: string; ratio: number }[] = []
      const shown = (element: Element | null): number =>
        element ? Number(getComputedStyle(element).opacity) * shown(element.parentElement) : 1
      for (const element of document.querySelectorAll(selector)) {
        // what is on its way in or out isn't there to be read
        if (shown(element) < 0.95) continue
        pen.fillStyle = getComputedStyle(element).color
        pen.fillRect(0, 0, 1, 1)
        const ink = light(pen.getImageData(0, 0, 1, 1).data)
        pen.drawImage(image, 0, 0)
        const range = document.createRange()
        range.selectNodeContents(element)
        const ratios: number[] = []
        for (const box of range.getClientRects()) {
          const left = Math.max(0, box.left * scale)
          const top = Math.max(0, box.top * scale)
          const width = Math.min(image.width, box.right * scale) - left
          const height = Math.min(image.height, box.bottom * scale) - top
          if (width < 1 || height < 1) continue
          const { data } = pen.getImageData(left, top, width, height)
          for (let at = 0; at < data.length; at += 4 * 7) {
            const behind = light(data, at)
            ratios.push((Math.max(ink, behind) + 0.05) / (Math.min(ink, behind) + 0.05))
          }
        }
        if (ratios.length === 0) continue
        // a drawing has a little noise in it. one point in a hundred may be worse
        ratios.sort((a, b) => a - b)
        found.push({
          words: (element.textContent ?? '').trim().slice(0, 40),
          ratio: ratios[Math.floor(ratios.length / 100)]!,
        })
      }
      return found
    },
    [selector, picture] as const,
  )
}
