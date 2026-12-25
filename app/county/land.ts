// the county behind the front page: a model cut from layers of card, the way architects build
// hills. x runs to the right, y up and z away from whoever looks at it. a truck is a unit and a
// half long, which is far too big for the hills and just right for finding it.

export type Spot = readonly [x: number, z: number]

// how thick a layer is
export const STEP = 0.26
export const WATER = 0.34
export const EDGE = { left: -36, right: 40, near: -20, far: 58 } as const

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low))
  return t * t * (3 - 2 * t)
}
const layer = (count: number) => (count + 0.5) * STEP

// ---- hills

function scatter(x: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, z: number): number {
  const [ix, iz] = [Math.floor(x), Math.floor(z)]
  const [tx, tz] = [x - ix, z - iz].map(t => t * t * t * (t * (6 * t - 15) + 10)) as [number, number]
  return mix(mix(scatter(ix, iz), scatter(ix + 1, iz), tx), mix(scatter(ix, iz + 1), scatter(ix + 1, iz + 1), tx), tz)
}
// the same every time, so the county looks the same to everybody
export function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- lines through the land

// a curve through some points, with a point about every quarter of a unit
export function curve(through: readonly Spot[], gap = 0.25): Spot[] {
  const at = (index: number): Spot => {
    if (index < 0) return [2 * through[0]![0] - through[1]![0], 2 * through[0]![1] - through[1]![1]]
    const last = through.length - 1
    if (index > last) return [2 * through[last]![0] - through[last - 1]![0], 2 * through[last]![1] - through[last - 1]![1]]
    return through[index]!
  }
  const line: Spot[] = []
  for (let part = 0; part < through.length - 1; part += 1) {
    const [a, b, c, d] = [at(part - 1), at(part), at(part + 1), at(part + 2)]
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / gap))
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps
      const along = (axis: 0 | 1) => 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * t + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t * t * t)
      line.push([along(0), along(1)])
    }
  }
  line.push(through[through.length - 1]!)
  return line
}

const river = curve([[-13, 60], [-5, 44], [3.5, 33], [6.5, 24], [4.2, 16], [0.8, 9.5], [0.2, 4], [-3.4, -4], [-5, -12], [-4, -24]], 0.5)

export type PlaceName = 'yard' | 'dig' | 'station' | 'pit' | 'town'
export interface Place {
  at: Spot
  // half its size, and how high it lies in layers
  half: Spot
  layers: number
}
export const PLACES: Readonly<Record<PlaceName, Place>> = {
  yard: { at: [8.6, -0.6], half: [4.4, 2.7], layers: 3 },
  // a trench across mill road
  dig: { at: [21.6, 12.2], half: [1.9, 1.5], layers: 5 },
  station: { at: [-6.4, 14.4], half: [2.3, 1.8], layers: 4 },
  pit: { at: [13.6, 24.6], half: [3.4, 2.6], layers: 7 },
  town: { at: [17.6, 8.6], half: [4.2, 2.4], layers: 4 },
}

export type RoadName = 'highway' | 'lane' | 'mill' | 'river' | 'quarry'
interface Way {
  through: readonly Spot[]
  // where it leaves another road, and the place it ends at
  from?: RoadName
  to?: PlaceName
}
const WAYS: Readonly<Record<RoadName, Way>> = {
  highway: { through: [[-40, 11], [-26, 8.4], [-14, 5.4], [-5, 5.2], [2, 5.8], [8.6, 5], [15, 4.6], [23, 3.2], [32, 4.4], [44, 8]] },
  lane: { through: [[8.6, 5], [8.6, 3.4], [8.6, 1]], from: 'highway', to: 'yard' },
  mill: { through: [[14.6, 4.62], [15, 7], [17.2, 10.2], [21, 12.1]], from: 'highway', to: 'dig' },
  river: { through: [[-8.6, 5.16], [-8.8, 8], [-8, 11.4], [-6.4, 13.8]], from: 'highway', to: 'station' },
  quarry: { through: [[15.9, 8.8], [14.4, 12.4], [16.4, 16.4], [15.4, 20], [13.6, 23.6]], from: 'mill', to: 'pit' },
}

export interface Road {
  line: Spot[]
  heights: number[]
}

const nearest = (line: readonly Spot[], [x, z]: Spot) => {
  let best = 0
  let least = Infinity
  line.forEach((spot, index) => {
    const far = (spot[0] - x) ** 2 + (spot[1] - z) ** 2
    if (far < least) [best, least] = [index, far]
  })
  return { index: best, far: Math.sqrt(least) }
}

const middle = (values: readonly number[], reach: number) => values.map((_, index) => {
  const part = values.slice(Math.max(0, index - reach), index + reach + 1)
  return part.reduce((sum, value) => sum + value, 0) / part.length
})

// the hills before anybody built on them
function wild(x: number, z: number): number {
  const bed = nearest(river, [x, z]).far
  const rough = noise(x * 0.085 + 3, z * 0.085 + 9) * 0.62 + noise(x * 0.19 + 31, z * 0.19) * 0.26 + noise(x * 0.42, z * 0.42 + 17) * 0.12
  // flat beside the river and near by, high at the back and on the right
  const rise = smooth(2.5, 17, bed) * (0.4 + 0.6 * smooth(-2, 16, z)) + smooth(18, 50, z) * 1.2 + smooth(24, 40, x) * 0.5 + smooth(-14, -34, x) * 0.5
  const hills = 0.72 + rough * rise * 4
  return mix(0.02, hills, smooth(0.9, 3.4, bed))
}

export const ROADS = (() => {
  const roads = {} as Record<RoadName, Road>
  for (const [name, { through, from, to }] of Object.entries(WAYS) as [RoadName, Way][]) {
    const line = curve(through)
    // it follows the hills, but not every bump, and keeps its feet dry
    let heights = middle(line.map(([x, z]) => Math.max(wild(x, z), WATER + 0.55)), 14)
    heights = middle(heights, 10)
    const tie = (index: number, height: number, sign: 1 | -1) => {
      const by = height - heights[index]!
      heights = heights.map((value, at) => value + by * (1 - smooth(0, 16, (at - index) * sign)))
    }
    if (from) tie(0, roads[from].heights[nearest(roads[from].line, line[0]!).index]!, 1)
    if (to) tie(line.length - 1, PLACES[to].layers * STEP + 0.02, -1)
    roads[name] = { line, heights }
  }
  return roads
})()

// road points by where they are, so that not every hill has to ask all of them
const CELL = 2.5
const paved = new Map<string, [x: number, z: number, height: number][]>()
for (const { line, heights } of Object.values(ROADS)) {
  line.forEach(([x, z], index) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
    const here = paved.get(key)
    if (here) here.push([x, z, heights[index]!])
    else paved.set(key, [[x, z, heights[index]!]])
  })
}
export function roadNear(x: number, z: number): { far: number, height: number } {
  const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)]
  let [far, height] = [Infinity, 0]
  for (let i = cx - 1; i <= cx + 1; i += 1) {
    for (let j = cz - 1; j <= cz + 1; j += 1) {
      for (const [px, pz, h] of paved.get(`${i},${j}`) ?? []) {
        const d = (px - x) ** 2 + (pz - z) ** 2
        if (d < far) [far, height] = [d, h]
      }
    }
  }
  return { far: Math.sqrt(far), height }
}

// how far outside a place, 0 inside it
export const outside = ({ at, half }: Place, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - at[0]) - half[0]), Math.max(0, Math.abs(z - at[1]) - half[1]))

export function landAt(x: number, z: number): number {
  let height = wild(x, z)
  for (const place of Object.values(PLACES)) height = mix(layer(place.layers), height, smooth(0.35, 3.2, outside(place, x, z)))
  const { far, height: road } = roadNear(x, z)
  // the river goes under a bridge, not through a dam
  if (far < 2.4 && nearest(river, [x, z]).far > 1.9) height = mix(road - 0.03, height, smooth(0.6, 2.4, far))
  return Math.max(height, 0.02)
}
export const topAt = (x: number, z: number) => Math.floor(landAt(x, z) / STEP) * STEP
