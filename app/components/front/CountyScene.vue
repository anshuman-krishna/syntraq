<script setup lang="ts">
import { createCounty, type County } from '~/county/county'
import { truckAt } from '~/county/day'
import { minuteAt, shotAt, STOPS, storyAt, type Box } from '~/county/stops'
import { onScreen, type Screen } from '~/county/view'

// the county behind the page. it drives what is on the board, and looks where the page is being read
const day = useSampleDay()

// minutes a second
const PACE = 9
const canvas = useTemplateRef('canvas')
const signs = useTemplateRef('signs')
const ready = ref(false)
const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value))

onMounted(async () => {
  const ends = new AbortController()
  const watcher = new ResizeObserver(() => measure())
  let county: County | null = null
  onBeforeUnmount(() => {
    ends.abort()
    watcher.disconnect()
    county?.destroy()
    county = null
  })

  // the first screen and every section that has a place in the county, and the words that the
  // picture steps back behind
  const stops = document.querySelectorAll<HTMLElement>('[data-stop]')
  const words = document.querySelector<HTMLElement>('[data-words]')
  let screen: Screen = { width: 1, height: 1 }
  let boxes: Box[] = []
  let text = { right: 0, bottom: 0 }
  // what lies over the picture. a sign that is half behind it would only look broken
  const over = document.querySelectorAll<HTMLElement>('[data-board], .panel')
  let covers: (Box & { left: number, right: number })[] = []
  let story = 0
  let exact: number = day.minute
  let fresh = true
  // the last stop that set the clock
  let stop = 0
  // how far down the page was when somebody took hold of the clock. it is theirs until the page
  // is scrolled on
  let held: number | null = null
  watch(() => day.playing, () => {
    held = scrollY
  })
  const shown = day.fleet.map(() => ({ far: 0, home: 0 }))
  // how wide each sign is, which only changes with what stands on it
  let sizes = day.fleet.map(() => 120)
  watch(() => day.signs, () => {
    sizes = day.fleet.map((_, index) => signs.value?.[index]?.firstElementChild?.clientWidth || 120)
  }, { flush: 'post' })
  const minutes = STOPS.map(({ minute }) => minute)

  function measure() {
    const box = (element: HTMLElement) => {
      const { top, bottom, left, right } = element.getBoundingClientRect()
      return { top: top + scrollY, bottom: bottom + scrollY, left, right }
    }
    screen = { width: canvas.value!.clientWidth, height: canvas.value!.clientHeight }
    boxes = Array.from(stops, box)
    covers = Array.from(over, box)
    const { right = 0, bottom = 0 } = words?.getBoundingClientRect() ?? {}
    text = { right, bottom: bottom + scrollY }
    if (county) county.fit(screen)
  }

  function clockwork(seconds: number, still: boolean) {
    if (Math.round(exact) !== day.minute) {
      exact = day.minute
      held = scrollY
    }
    if (held !== null && Math.abs(scrollY - held) > 60) held = null
    const goal = held === null ? minuteAt(scrollY, innerHeight, boxes, minutes) : null
    const here = Math.round(story)
    if (still) {
      if (held === null && here !== stop) exact = minutes[here]!
    }
    else if (goal === null) {
      if (day.playing) exact += seconds * PACE
      if (exact >= day.to) exact = day.from
    }
    else exact += clamp(goal - exact, seconds * 700)
    stop = here
    if (Math.round(exact) !== day.minute) day.minute = Math.round(exact)
  }

  function tick(seconds: number, still: boolean) {
    const wanted = storyAt(scrollY, innerHeight, boxes)
    story = still ? Math.round(wanted) : Math.abs(wanted - story) < 1e-4 || fresh ? wanted : story + (wanted - story) * (1 - Math.exp(-seconds * 9))
    clockwork(seconds, still)
    const trucks = day.trips.map((trips, index) => {
      const goal = truckAt(trips, exact)
      const truck = shown[index]!
      // a shift that moves takes its truck along, but not all at once
      const [far, home] = still || fresh ? [9, 9] : [seconds * 0.8, seconds * 2.4]
      truck.far += clamp(goal.far - truck.far, far)
      truck.home += clamp(goal.home - truck.home, home)
      return { ...truck, out: goal.at !== 'yard', bad: day.signs[index]!.level === 'block' }
    })
    fresh = false
    // still pictures don't follow every line, only every third of the words
    const step = still ? Math.max(1, text.bottom / 3) : 0.01
    const left = Math.ceil(Math.max(0, text.bottom - scrollY) / step) * step
    const narrow = screen.width < 720
    return {
      minute: exact,
      trucks,
      shot: shotAt(story, screen),
      veil: [narrow ? 2 : (text.right + 30) / screen.width, 1 - (left + 10) / screen.height, 0.1, Math.min(1, left / screen.height / 0.12)] as const,
    }
  }

  // signs are part of the page, so that they are as sharp as the rest of it
  let places: ReturnType<typeof onScreen>[] = day.fleet.map(() => null)
  function moved(view: { matrix: Float32Array } | null, trucks: readonly (readonly [number, number, number])[]) {
    places = trucks.map(([x, y, z]) => view && onScreen(view.matrix, [x, y + 0.8, z], screen))
    places.forEach((at, index) => {
      const sign = signs.value?.[index]
      if (at && sign) sign.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`
    })
    makeWay()
  }

  // the page scrolls over a sign long before a slow machine has drawn the next picture
  function makeWay() {
    signs.value?.forEach((sign, index) => {
      const at = places[index]
      const [wide, high] = [sizes[index]! / 2 + 8, 62]
      const seen = !!at && at.x > wide && at.x < screen.width - wide && at.y > 60 + high && at.y < screen.height
        && !(at.y < text.bottom - scrollY + high && at.x < text.right + wide)
        && !covers.some(({ top, bottom, left, right }) => at.y > top - scrollY && at.y - high < bottom - scrollY && at.x + wide > left && at.x - wide < right)
      sign.toggleAttribute('data-away', !seen)
    })
  }

  function none() {
    county?.destroy()
    county = null
    ready.value = false
    day.scene = 'none'
    day.playing = false
    // the day goes by as the page is read, whether anybody can see it or not
    measure()
    tick(0, true)
  }
  // a phone short of memory takes the drawing away
  canvas.value!.addEventListener('webglcontextlost', none, { signal: ends.signal })

  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  calm.addEventListener('change', () => county?.rest(), { signal: ends.signal })
  try {
    const made = await createCounty(canvas.value!, {
      calm: calm.matches, tick, moved,
      tired: () => {
        day.scene = 'still'
        day.playing = false
      },
    })
    if (ends.signal.aborted) return made?.destroy()
    county = made
  }
  catch (cause) {
    // the page is fine without it
    if (!ends.signal.aborted) reportError(cause)
  }
  if (ends.signal.aborted) return
  for (const one of [document.body, canvas.value!, ...over]) watcher.observe(one)
  function redraw() {
    if (!county) tick(0, true)
    else if (county.still) county.draw()
  }
  addEventListener('scroll', () => {
    makeWay()
    redraw()
  }, { passive: true, signal: ends.signal })
  if (!county) return none()
  measure()
  watch([() => day.trips, () => day.minute, () => day.signs], redraw)
  day.scene = county.still ? 'still' : 'live'
  day.playing = !county.still
  ready.value = true
})
</script>

<template>
  <div class="county" :data-ready="ready || undefined" aria-hidden="true">
    <canvas ref="canvas" />
    <div v-for="sign in day.signs" :key="sign.vehicle" ref="signs" class="sign" :data-level="sign.level ?? undefined" :data-empty="!sign.text || undefined">
      <span class="plate"><b>{{ sign.text }}</b>{{ sign.vehicle }}</span>
    </div>
  </div>
</template>

<style scoped>
/* as high as the screen ever gets, so that a phone's toolbar doesn't resize the picture */
.county { position: sticky; top: 0; z-index: 0; height: 100lvh; margin-bottom: -100lvh; overflow: clip; pointer-events: none; }
canvas { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity 0.9s; }
[data-ready] canvas { opacity: 1; }
/* chrome without a graphics chip doesn't draw what is behind the board. but it takes the picture to
   be the other way up, and so cuts the hole somewhere else. it leaves things in perspective alone,
   and this one changes nothing */
[data-scene='still'] canvas { transform: perspective(1px) translateZ(0); }
.sign { position: absolute; left: 0; top: 0; width: 0; opacity: 0; transition: opacity 0.2s; }
[data-ready] .sign { opacity: 1; }
.sign[data-away], .sign[data-empty] { opacity: 0; }
/* a road sign on a post */
.sign::before { content: ''; position: absolute; left: -1px; bottom: 0; width: 2px; height: 16px; background: var(--sign, var(--accent)); }
.plate {
  position: absolute; bottom: 16px; left: 0; translate: -50% 0; padding: 4px 10px 5px; white-space: nowrap; border-radius: 3px; background: var(--sign, var(--accent)); color: var(--on-sign, var(--on-accent));
  box-shadow: inset 0 0 0 1px var(--sign, var(--accent)), inset 0 0 0 2px var(--on-sign, var(--on-accent)); font: 500 12.5px/15px var(--font-narrow);
}
.plate b { display: block; font-weight: 600; font-size: 14px; line-height: 17px; }
.sign[data-level='warn'] { --sign: var(--warn); --on-sign: var(--panel); }
.sign[data-level='block'] { --sign: var(--bad); --on-sign: var(--panel); }
@media print { .county { display: none; } }
</style>
