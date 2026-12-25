import { curve, PLACES, ROADS, STEP, type RoadName, type Spot } from './land'

// the way each truck drives, from its place in the yard to where it works. it stays on the right
// of the road, both ways

export interface Route {
  line: readonly Spot[]
  heights: readonly number[]
  // how far along each point is, 0 to 1
  along: readonly number[]
  long: number
}
export interface Pose {
  at: readonly [x: number, y: number, z: number]
  // which way it looks, 0 is away from the reader
  heading: number
  // how steep the road is there, going up is more than 0
  climb: number
}

const LANE = 0.23
const nearest = (line: readonly Spot[], [x, z]: Spot) => line.reduce((best, spot, index) => Math.hypot(spot[0] - x, spot[1] - z) < Math.hypot(line[best]![0] - x, line[best]![1] - z) ? index : best, 0)

function piece(name: RoadName, from: Spot | null, to: Spot | null): { line: Spot[], heights: number[] } {
  const { line, heights } = ROADS[name]
  const [a, b] = [from ? nearest(line, from) : 0, to ? nearest(line, to) : line.length - 1]
  const cut = <T>(list: readonly T[]) => a <= b ? list.slice(a, b + 1) : list.slice(b, a + 1).reverse()
  return { line: cut(line), heights: cut(heights) }
}

function drive(slot: Spot, ...pieces: { line: Spot[], heights: number[] }[]): Route {
  const lane = ROADS.lane.line
  const yard = PLACES.yard.layers * STEP + 0.03
  const start = curve([slot, [slot[0], slot[1] + 0.9], [(slot[0] + lane.at(-1)![0]) / 2, 0.55], lane.at(-1)!])
  let line = [...start.slice(0, -1), ...pieces.flatMap(one => one.line)]
  let heights = [...start.slice(0, -1).map(() => yard), ...pieces.flatMap(one => one.heights)]
  // nobody turns a truck on the spot at a junction
  const soften = (values: readonly number[]) => values.map((value, index) => {
    const reach = Math.min(4, index, values.length - 1 - index)
    return reach === 0 ? value : values.slice(index - reach, index + reach + 1).reduce((sum, one) => sum + one, 0) / (2 * reach + 1)
  })
  const [xs, zs] = [soften(line.map(spot => spot[0])), soften(line.map(spot => spot[1]))]
  line = xs.map((x, index) => [x, zs[index]!])
  heights = soften(heights)
  const far = [0]
  for (let index = 1; index < line.length; index += 1) far.push(far[index - 1]! + Math.hypot(line[index]![0] - line[index - 1]![0], line[index]![1] - line[index - 1]![1]))
  const long = far.at(-1)!
  return { line, heights, along: far.map(value => value / long), long }
}

const out = () => piece('lane', PLACES.yard.at, null)
const lane = () => {
  const { line, heights } = out()
  return { line: line.reverse(), heights: heights.reverse() }
}
const [gate, mill, station, fork]: Spot[] = [[8.6, 5], [14.6, 4.62], [-8.6, 5.16], [15.9, 8.8]]

const SLOTS = [[7.3, -1.5], [8.6, -1.5], [9.9, -1.5]] as const satisfies readonly Spot[]
export const ROUTES: readonly Route[] = [
  drive(SLOTS[0], lane(), piece('highway', gate!, mill!), piece('mill', null, null)),
  drive(SLOTS[1], lane(), piece('highway', gate!, station!), piece('river', null, null)),
  drive(SLOTS[2], lane(), piece('highway', gate!, mill!), piece('mill', null, fork!), piece('quarry', null, null)),
]

// far is 0 in the yard and 1 at work. home is 0 while it looks away from the yard and 1 when it
// has turned around
export function poseOn({ line, heights, along }: Route, far: number, home: number): Pose {
  const at = Math.min(1, Math.max(0, far))
  let [low, high] = [0, along.length - 1]
  while (high - low > 1) {
    const half = (low + high) >> 1
    if (along[half]! <= at) low = half
    else high = half
  }
  const t = (at - along[low]!) / (along[high]! - along[low]!)
  const mix = (a: number, b: number) => a + (b - a) * t
  const way = (index: number): Spot => {
    const [a, b] = [line[Math.max(0, index - 2)]!, line[Math.min(line.length - 1, index + 2)]!]
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
  }
  const [wa, wb] = [way(low), way(high)]
  const [dx, dz] = [mix(wa[0], wb[0]), mix(wa[1], wb[1])]
  // no lanes in the yard and at work
  const side = LANE * (1 - 2 * home) * Math.min(1, at * 12, (1 - at) * 12)
  const step = Math.max(1e-6, (along[high]! - along[low]!) * 40)
  return {
    at: [mix(line[low]![0], line[high]![0]) + dz * side, mix(heights[low]!, heights[high]!) + 0.02, mix(line[low]![1], line[high]![1]) - dx * side],
    heading: Math.atan2(dx, dz) + home * Math.PI,
    climb: Math.atan((heights[high]! - heights[low]!) / step) * (1 - 2 * home) * 0.6,
  }
}
