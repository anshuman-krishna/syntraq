import type { Screen, Shot } from './view'

// the page goes through one day from top to bottom. at every stop the camera looks at a place,
// at a time when something is going on there

export interface Stop {
  minute: number
  shot: Shot
}
const at = (minute: number, eye: Shot['eye'], look: Shot['look'], goal: Shot['goal'], spread = 0.8): Stop => ({ minute, shot: { eye, look, goal, spread } })
const [LEFT, RIGHT] = [[0.33, 0.5], [0.67, 0.5]] as const

export const STOPS: readonly Stop[] = [
  // the whole county, with the river under the words
  at(390, [-2, 13, -20.5], [8.6, 0, 5], [0.66, 0.37], 0.98),
  // three trucks in the yard, before anybody leaves
  at(312, [3.2, 3.4, -6.8], [8.4, 0.9, -0.8], RIGHT),
  // one that nobody came for
  at(380, [10.1, 2.7, 4.3], [8.7, 1, -1.4], LEFT),
  // the trench across mill road
  at(530, [17, 4.4, 7.2], [21.4, 1.4, 12.2], RIGHT),
  // the workshop
  at(915, [5, 3.3, -5.2], [10.1, 1, -0.7], LEFT),
  // over the substation, back to the bridge and the yard
  at(1080, [-12.4, 5.2, 21], [-3.4, 0.7, 10.6], RIGHT, 0.85),
  // the last one comes home
  at(1348, [6.4, 4, -3.8], [12.2, 1, 5], LEFT, 0.8),
  // from above, like the map on the wall
  at(1400, [6, 24, -12], [8, 0, 4], [0.5, 0.34], 0.95),
]

export interface Box {
  top: number
  bottom: number
}
const clamp = (value: number) => Math.min(1, Math.max(0, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// how far the page has come: 2 is the second stop, 2.5 is halfway to the next one. the camera
// leaves when the words of a stop do, and has arrived before the next ones are read
export function storyAt(scroll: number, height: number, boxes: readonly Box[]): number {
  let story = 0
  for (let index = 0; index < boxes.length - 1; index += 1) {
    const { top, bottom } = boxes[index]!
    const from = index === 0 ? bottom - height * 0.66 : Math.max(bottom - height * 0.82, (top + bottom) / 2 - height * 0.46)
    const to = boxes[index + 1]!.top - height * 0.58
    story += clamp((scroll - from) / Math.max(1, to - from))
  }
  return story
}

// the time of day follows the page, at an even pace. null while the first screen is in sight,
// where the clock runs by itself
export function minuteAt(scroll: number, height: number, boxes: readonly Box[], minutes: readonly number[]): number | null {
  const left = boxes[0]!.bottom - height * 0.66
  if (boxes.length < 2 || scroll < left) return null
  const middle = (index: number) => (boxes[index]!.top + boxes[index]!.bottom) / 2 - height / 2
  if (scroll < middle(1)) return mix(minutes[1]! - 12, minutes[1]!, clamp((scroll - left) / (middle(1) - left)))
  for (let index = 1; index < boxes.length - 1; index += 1) {
    if (scroll < middle(index + 1)) return mix(minutes[index]!, minutes[index + 1]!, (scroll - middle(index)) / (middle(index + 1) - middle(index)))
  }
  return minutes[boxes.length - 1]!
}

// slow at both ends, but never standing still while somebody scrolls
const ease = (t: number) => 0.2 * t + 0.8 * t * t * t * (t * (6 * t - 15) + 10)

export function shotAt(story: number, { width, height }: Screen): Shot {
  const index = Math.min(STOPS.length - 2, Math.max(0, Math.floor(story)))
  const t = ease(clamp(story - index))
  const [a, b] = [STOPS[index]!.shot, STOPS[index + 1]!.shot]
  const far = Math.hypot(a.eye[0] - b.eye[0], a.eye[2] - b.eye[2])
  // up and over, not through the houses
  const over = Math.sin(t * Math.PI) * Math.min(7, far * 0.32)
  const point = (from: Shot['eye'], to: Shot['eye'], up = 0): Shot['eye'] => [mix(from[0], to[0], t), mix(from[1], to[1], t) + up, mix(from[2], to[2], t)]
  // on a narrow screen the words are under the picture, not beside it
  const tall = clamp((1.15 - width / height) / 0.35)
  const goal = [mix(mix(a.goal[0], b.goal[0], t), 0.5, tall), mix(mix(a.goal[1], b.goal[1], t), story < 0.5 ? 0.46 : 0.36, tall)] as const
  return { eye: point(a.eye, b.eye, over), look: point(a.look, b.look), goal, spread: mix(a.spread, b.spread, t) }
}
