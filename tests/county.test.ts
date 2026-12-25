import { describe, expect, it } from 'vitest'
import { minutesInDay } from '../app/utils/board'
import { cutLand } from '../app/county/cut'
import { DAY, tripsOf, truckAt } from '../app/county/day'
import { EDGE, landAt, PLACES, roadNear, STEP, WATER } from '../app/county/land'
import { POINT_BYTES, STUFF, type Mesh } from '../app/county/model'
import { poseOn, ROUTES } from '../app/county/routes'
import { DATE, FLEET, SHIFTS } from '../app/county/sample'
import { LAMPS } from '../app/county/shaders'
import { minuteAt, shotAt, STOPS, storyAt } from '../app/county/stops'
import { fir, hauler, hydrovac, put } from '../app/county/things'
import { matrixOf, onScreen } from '../app/county/view'
import type { Shift } from '../shared/roster'

function check({ points, corners }: Mesh) {
  const count = points.byteLength / POINT_BYTES
  const [floats, signed, bytes] = [new Float32Array(points), new Int8Array(points), new Uint8Array(points)]
  let [lost, blunt, unknown] = [0, 0, 0]
  for (let i = 0; i < count; i += 1) {
    const from = i * POINT_BYTES + 12
    if (![0, 1, 2].every(axis => Number.isFinite(floats[i * 5 + axis]))) lost += 1
    if (Math.abs(Math.hypot(signed[from]!, signed[from + 1]!, signed[from + 2]!) / 127 - 1) > 0.02) blunt += 1
    if (bytes[from + 4]! > STUFF.water) unknown += 1
  }
  return { lost, blunt, unknown, outside: corners.filter(corner => corner >= count).length }
}

describe('the model', () => {
  it('is made of whole triangles, each with a side and a material', () => {
    const { mesh, trees, lamps } = put()
    for (const one of [cutLand(1), mesh, fir(), hydrovac(), hauler()]) expect(check(one)).toEqual({ lost: 0, blunt: 0, unknown: 0, outside: 0 })
    expect(trees.length % 5).toBe(0)
    expect(lamps).toHaveLength(LAMPS)
  })

  it('cuts every sheet at its height, and covers all of the land', () => {
    // a plain slope from one side to the other, ten sheets high
    const slope = (x: number) => x * STEP
    const { points, corners } = cutLand(0.5, slope, { left: 0, right: 10, near: 0, far: 4 })
    const floats = new Float32Array(points)
    const signed = new Int8Array(points)
    const at = (corner: number) => [floats[corner * 5]!, floats[corner * 5 + 1]!, floats[corner * 5 + 2]!] as const
    let level = 0
    for (let i = 0; i < corners.length; i += 3) {
      const [a, b, c] = [at(corners[i]!), at(corners[i + 1]!), at(corners[i + 2]!)]
      if (signed[corners[i]! * POINT_BYTES + 13] !== 127) continue
      for (const [x, y] of [a, b, c]) {
        expect(y / STEP).toBeCloseTo(Math.round(y / STEP), 4)
        expect(y).toBeLessThanOrEqual(slope(x) + 1e-4)
      }
      level += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2
    }
    expect(level).toBeCloseTo(40, 1)
  })

  it('has no tree in the river, on a road or on somebody\'s yard', () => {
    const { trees } = put()
    expect(trees.length / 5).toBeGreaterThan(100)
    for (let i = 0; i < trees.length; i += 5) {
      const [x, y, z] = [trees[i]!, trees[i + 1]!, trees[i + 2]!]
      expect(y).toBeGreaterThan(WATER)
      expect(roadNear(x, z).far).toBeGreaterThan(0.6)
      for (const { at, half } of Object.values(PLACES)) expect(Math.abs(x - at[0]) < half[0] - 0.4 && Math.abs(z - at[1]) < half[1] - 0.4).toBe(false)
      expect(x > EDGE.left && x < EDGE.right && z > EDGE.near && z < EDGE.far).toBe(true)
    }
  })
})

describe('the roads', () => {
  it('take every truck to its work without a jump, a spin or a dive into the hill', () => {
    for (const route of ROUTES) {
      let before = poseOn(route, 0, 0)
      for (let far = 0.002; far <= 1; far += 0.002) {
        const pose = poseOn(route, far, 0)
        const gone = Math.hypot(pose.at[0] - before.at[0], pose.at[2] - before.at[2])
        expect(gone).toBeLessThan(route.long * 0.004)
        const turn = Math.abs(Math.atan2(Math.sin(pose.heading - before.heading), Math.cos(pose.heading - before.heading)))
        expect(turn).toBeLessThan(0.35)
        // in the yard and at work they stand on a level place, on the way there is a road under them
        const [x, y, z] = pose.at
        if (roadNear(x, z).far < 0.5) expect(y - landAt(x, z)).toBeGreaterThan(-0.06)
        before = pose
      }
    }
  })

  it('are driven on the right, there and back', () => {
    const route = ROUTES[0]!
    const [out, back] = [poseOn(route, 0.4, 0), poseOn(route, 0.4, 1)]
    // what is right of somebody who looks away from the reader is more to the right
    const right = Math.cos(out.heading) * (out.at[0] - back.at[0]) - Math.sin(out.heading) * (out.at[2] - back.at[2])
    expect(right).toBeGreaterThan(0.3)
    expect(Math.abs(Math.cos(out.heading) + Math.cos(back.heading))).toBeLessThan(1e-9)
  })
})

describe('a truck', () => {
  const trips = (shifts: Shift[], id = 'h11') => tripsOf(id, shifts, DATE, minutesInDay)
  const shift = (startTime: string, endTime: string, employeeId = 'ana', extra: Partial<Shift> = {}): Shift =>
    ({ id: `${employeeId}${startTime}`, employeeId, vehicleId: 'h11', date: DATE, startTime, endTime, status: 'scheduled', notes: null, version: 1, ...extra })

  it('leaves when the shift begins, and is back in the yard when it ends', () => {
    const own = trips([shift('06:00', '14:00')])
    expect(truckAt(own, 359)).toMatchObject({ far: 0, at: 'yard', crew: [] })
    expect(truckAt(own, 380)).toMatchObject({ at: 'road', crew: ['ana'], home: 0 })
    expect(truckAt(own, 600)).toMatchObject({ far: 1, at: 'work' })
    const home = truckAt(own, 820)
    expect(home).toMatchObject({ at: 'road', home: 1 })
    expect(home.far).toBeLessThan(0.5)
    expect(truckAt(own, 840)).toMatchObject({ far: 0, at: 'yard', crew: [] })
  })

  it('turns around halfway when there isn\'t time to get there', () => {
    const own = trips([shift('06:00', '07:00')])
    const far = Array.from({ length: 61 }, (_, minute) => truckAt(own, 360 + minute).far)
    expect(Math.max(...far)).toBe(far[30])
    expect(Math.max(...far)).toBeLessThan(0.6)
  })

  it('stays out while one crew takes over from another, and forgets shifts that are cancelled', () => {
    expect(trips([shift('06:00', '14:00'), shift('13:00', '21:00', 'ben')])).toHaveLength(1)
    expect(trips([shift('06:00', '14:00'), shift('15:00', '21:00', 'ben')])).toHaveLength(2)
    expect(trips([shift('06:00', '14:00', 'ana', { status: 'cancelled' })])).toEqual([])
    const both = truckAt(trips([shift('06:00', '14:00'), shift('13:00', '21:00', 'ben')]), 805)
    expect(both.crew).toEqual(['ana', 'ben'])
  })

  it('is never in two places from one minute to the next', () => {
    for (const { id } of FLEET) {
      let before = truckAt(trips(SHIFTS, id), DAY.from).far
      for (let minute = DAY.from + 1; minute < DAY.to; minute += 1) {
        const { far } = truckAt(trips(SHIFTS, id), minute)
        expect(Math.abs(far - before)).toBeLessThan(0.03)
        before = far
      }
    }
  })
})

describe('the way down the page', () => {
  const height = 900
  // the first screen, and a sheet in the middle of a screen and a half for each of the others
  const boxes = STOPS.map((_, index) => index === 0 ? { top: 0, bottom: 900 } : { top: 900 + (index - 1) * 1500 + 500, bottom: 900 + (index - 1) * 1500 + 1000 })
  const end = boxes.at(-1)!.bottom

  it('comes past every stop, and is there while its words are read', () => {
    let before = 0
    for (let scroll = 0; scroll < end; scroll += 10) {
      const story = storyAt(scroll, height, boxes)
      expect(story).toBeGreaterThanOrEqual(before)
      expect(story - before).toBeLessThan(0.05)
      before = story
    }
    expect(storyAt(0, height, boxes)).toBe(0)
    boxes.slice(1).forEach((box, index) => expect(storyAt((box.top + box.bottom - height) / 2, height, boxes)).toBe(index + 1))
  })

  it('leaves the clock to the reader at the top, and shows the time of each stop further down', () => {
    const minutes = STOPS.map(({ minute }) => minute)
    expect(minuteAt(0, height, boxes, minutes)).toBeNull()
    expect(minuteAt(250, height, boxes, minutes)).toBeNull()
    boxes.slice(1).forEach((box, index) => expect(minuteAt((box.top + box.bottom - height) / 2, height, boxes, minutes)).toBeCloseTo(minutes[index + 1]!, 6))
    let before = 0
    for (let scroll = 400; scroll < end; scroll += 10) {
      const minute = minuteAt(scroll, height, boxes, minutes)!
      expect(minute).toBeGreaterThanOrEqual(before)
      before = minute
    }
  })

  it.each([[1440, 900], [390, 844], [820, 1180], [2560, 1080]])('keeps the camera above ground on a screen of %i by %i', (width, high) => {
    const screen = { width, height: high }
    for (let story = 0; story <= STOPS.length - 1; story += 0.02) {
      const shot = shotAt(story, screen)
      expect(shot.eye[1] - landAt(shot.eye[0], shot.eye[2])).toBeGreaterThan(0.9)
      // what it looks at is where it should be on the screen
      const at = onScreen(matrixOf(shot, screen), shot.look, screen)!
      expect(at.x / width).toBeCloseTo(shot.goal[0], 4)
      expect(at.y / high).toBeCloseTo(shot.goal[1], 4)
    }
  })
})
