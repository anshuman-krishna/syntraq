import { landAt, outside, PLACES, random, ROADS, roadNear, STEP, topAt, WATER, type PlaceName, type Spot } from './land'
import { Model, STUFF, type Mesh, type Point } from './model'

// everything that stands on the land: roads, the yard, three places to work, a small town

const floor = (place: PlaceName) => PLACES[place].layers * STEP
const on = (place: PlaceName, x: number, z: number, up = 0): Point => [PLACES[place].at[0] + x, floor(place) + up, PLACES[place].at[1] + z]

function pave(model: Model): void {
  const half = 0.44
  for (const [name, { line, heights }] of Object.entries(ROADS)) {
    const side = line.map((_, index) => {
      const [a, b] = [line[Math.max(0, index - 1)]!, line[Math.min(line.length - 1, index + 1)]!]
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [(b[1] - a[1]) / long, -(b[0] - a[0]) / long] as const
    })
    const wide = name === 'highway' ? half * 1.12 : half
    const rail = (index: number, by: number, down: number): Point => [line[index]![0] + side[index]![0] * by, heights[index]! - down, line[index]![1] + side[index]![1] * by]
    // a little lower where two roads meet, or they would fight about who is on top
    const sink = name === 'highway' ? 0 : name === 'mill' ? 0.004 : 0.008
    for (let index = 0; index < line.length - 1; index += 1) {
      const strip = (from: number, to: number, down: [number, number], normal: Point, stuff: typeof STUFF.road | typeof STUFF.edge, tone: number) =>
        model.face([rail(index, from, down[0] + sink), rail(index + 1, from, down[0] + sink), rail(index + 1, to, down[1] + sink), rail(index, to, down[1] + sink)], normal, stuff, tone)
      strip(-wide, wide, [0, 0], [0, 1, 0], STUFF.road, 0)
      const [sx, sz] = side[index]!
      strip(wide, wide + 0.02, [0, 0.34], [sx, 0, sz], STUFF.edge, 0.7)
      strip(-wide - 0.02, -wide, [0.34, 0], [-sx, 0, -sz], STUFF.edge, 0.7)
      // the line in the middle, two on, two off
      if (index % 4 < 2 && index > 3 && index < line.length - 4) model.face([rail(index, -0.022, -0.006), rail(index + 1, -0.022, -0.006), rail(index + 1, 0.022, -0.006), rail(index, 0.022, -0.006)], [0, 1, 0], STUFF.line)
    }
  }
}

// the highway crosses the river on legs, with a railing on each side
function bridge(model: Model): void {
  const { line, heights } = ROADS.highway
  for (let index = 1; index < line.length - 1; index += 1) {
    const [x, z] = line[index]!
    if (x < -3.1 || x > 3.4) continue
    const [dx, dz] = [line[index + 1]![0] - line[index - 1]![0], line[index + 1]![1] - line[index - 1]![1]]
    const long = Math.hypot(dx, dz)
    const turn = Math.atan2(dx, dz)
    for (const side of [-0.47, 0.47]) {
      const at: Point = [x + dz / long * side, heights[index]!, z - dx / long * side]
      if (index % 3 === 0) model.box(at, [0.03, 0.2, 0.03], STUFF.steel)
      model.box([at[0], at[1] + 0.19, at[2]], [0.022, 0.022, long / 2 + 0.02], STUFF.steel, { turn })
    }
    if (index % 7 === 0) model.box([x, 0, z], [0.72, heights[index]! - 0.1, 0.16], STUFF.white, { turn, tone: 0.1 })
  }
}

const LAMPS: Point[] = []
function lampPost(model: Model, [x, y, z]: Point, high = 1.7, reach = 0.34, turn = 0): void {
  model.tube([x, y + high / 2, z], 0.028, high, STUFF.steel, { along: 'y', sides: 6 })
  const [dx, dz] = [Math.sin(turn) * reach, Math.cos(turn) * reach]
  model.box([x + dx / 2, y + high - 0.03, z + dz / 2], [0.04, 0.03, reach], STUFF.steel, { turn })
  model.box([x + dx, y + high - 0.055, z + dz], [0.11, 0.03, 0.2], STUFF.lamp, { turn })
  LAMPS.push([x + dx, y + high - 0.1, z + dz])
}

function windows(model: Model, at: Point, [wide, , long]: Point, turn: number, rng: () => number, rows = 1): void {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
  const put = (x: number, y: number, z: number): Point => [at[0] + x * cos + z * sin, at[1] + y, at[2] - x * sin + z * cos]
  for (const [along, off, nx, nz] of [[wide, -long / 2 - 0.006, 0, -1], [wide, long / 2 + 0.006, 0, 1], [long, -wide / 2 - 0.006, -1, 0], [long, wide / 2 + 0.006, 1, 0]] as const) {
    const count = Math.max(1, Math.floor(along / 0.42))
    for (let row = 0; row < rows; row += 1) {
      for (let i = 0; i < count; i += 1) {
        const middle = ((i + 0.5) / count - 0.5) * along * 0.86
        const lit = rng() < 0.55 ? 0.4 + rng() * 0.6 : 0
        const [w, low, high] = [0.075, 0.2 + row * 0.42, 0.42 + row * 0.42]
        const corner = (a: number, y: number) => nx === 0 ? put(a, y, off) : put(off, y, a)
        model.face([corner(middle - w, low), corner(middle + w, low), corner(middle + w, high), corner(middle - w, high)], [nx * cos + nz * sin, 0, -nx * sin + nz * cos], STUFF.window, lit)
      }
    }
  }
}

function yard(model: Model, rng: () => number): void {
  const at = (x: number, z: number, up = 0) => on('yard', x, z, up)
  model.box(at(0, 0), [8.5, 0.03, 5.1], STUFF.road)
  // the three places the trucks stand in
  for (const x of [-1.95, -0.65, 0.65, 1.95]) model.box(at(x, -0.75, 0.03), [0.03, 0.006, 1.9], STUFF.line)
  // the office
  model.house(at(-3.2, 0.9), [1.7, 0.72, 1.2], 0.4, Math.PI / 2, 0.2)
  windows(model, at(-3.2, 0.9), [1.7, 0, 1.2], Math.PI / 2, rng)
  // the workshop, with a door big enough for a truck
  const shop = at(3.1, 0.3)
  model.box(shop, [1.9, 1.15, 2.9], STUFF.white, { top: STUFF.roof })
  for (const z of [-0.78, 0.72]) model.face([[shop[0] - 0.956, shop[1] + 0.02, shop[2] + z - 0.5], [shop[0] - 0.956, shop[1] + 0.02, shop[2] + z + 0.5], [shop[0] - 0.956, shop[1] + 0.92, shop[2] + z + 0.5], [shop[0] - 0.956, shop[1] + 0.92, shop[2] + z - 0.5]], [-1, 0, 0], STUFF.window, z < 0 ? 0.9 : 0.25)
  model.box(at(3.1, 0.3, 1.15), [0.5, 0.16, 0.5], STUFF.steel)
  // what lies around in every yard
  for (const [x, z, tone] of [[-3.5, -1.5, 0.5], [-3.5, -2.06, 0.15]] as const) model.box(at(x, z, 0.03), [1.35, 0.46, 0.5], STUFF.steel, { tone })
  for (let i = 0; i < 5; i += 1) model.tube(at(-1.1 + (i % 3) * 0.16 + (i > 2 ? 0.08 : 0), -2.25, 0.1 + (i > 2 ? 0.13 : 0)), 0.075, 1.1, STUFF.white, { along: 'x', sides: 8, end: STUFF.dark })
  // a fence, open where the lane comes in
  const [w, d] = [4.25, 2.55]
  for (const [x1, z1, x2, z2] of [[-w, -d, w, -d], [w, -d, w, d], [-w, -d, -w, d], [-w, d, -0.7, d], [0.7, d, w, d]] as const) {
    const long = Math.hypot(x2 - x1, z2 - z1)
    const posts = Math.round(long / 0.55)
    for (let i = 0; i <= posts; i += 1) model.box(at(x1 + (x2 - x1) * i / posts, z1 + (z2 - z1) * i / posts), [0.03, 0.34, 0.03], STUFF.steel)
    for (const up of [0.16, 0.3]) model.box(at((x1 + x2) / 2, (z1 + z2) / 2, up), [Math.max(0.015, Math.abs(x2 - x1)), 0.015, Math.max(0.015, Math.abs(z2 - z1))], STUFF.steel)
  }
  somebody(model, at(-2.2, -0.35, 0.03), 0.4)
  somebody(model, at(-1.95, -0.2, 0.03), 2)
  lampPost(model, at(-1.95, 1.3), 1.9, 0.4, 2.5)
  lampPost(model, at(1.95, 1.3), 1.9, 0.4, -2.5)
}

// somebody made of card, the way architects put them in to show how big things are
function somebody(model: Model, [x, y, z]: Point, turn: number): void {
  model.box([x, y, z], [0.1, 0.23, 0.06], STUFF.white, { turn, tone: 0.6, slim: [0.8, 0.9] })
  model.tube([x, y + 0.27, z], 0.032, 0.06, STUFF.white, { along: 'y', sides: 7, tone: 0.6 })
}

const cone = (model: Model, [x, y, z]: Point, radius: number, high: number, stuff: typeof STUFF.earth | typeof STUFF.beacon, tone = 0) => {
  const sides = 12
  const slope = Math.hypot(radius, high)
  for (let i = 0; i < sides; i += 1) {
    const [a, b] = [i, i + 1].map(n => n / sides * 2 * Math.PI) as [number, number]
    const m = (a + b) / 2
    model.face([[x + Math.cos(a) * radius, y, z + Math.sin(a) * radius], [x + Math.cos(b) * radius, y, z + Math.sin(b) * radius], [x, y + high, z]], [Math.cos(m) * high / slope, radius / slope, Math.sin(m) * high / slope], stuff, tone)
  }
}

function works(model: Model): void {
  // mill road is open, there is a water main under it
  const dig = (x: number, z: number, up = 0) => on('dig', x, z, up)
  model.box(dig(0.75, 0.1, -0.02), [1.05, 0.04, 0.46], STUFF.dark)
  model.tube(dig(0.75, 0.1, 0.02), 0.07, 1, STUFF.white, { along: 'x', sides: 8 })
  cone(model, dig(0.95, 0.95), 0.52, 0.42, STUFF.earth, 0.5)
  for (const [x, z] of [[-0.05, -0.42], [0.45, -0.5], [0.95, -0.5], [1.45, -0.42]] as const) {
    model.box(dig(x, z, 0.16), [0.42, 0.13, 0.03], STUFF.white)
    model.box(dig(x, z, 0.19), [0.13, 0.071, 0.034], STUFF.beacon, { tone: 0.2 })
    for (const leg of [-0.16, 0.16]) model.box(dig(x + leg, z), [0.025, 0.2, 0.05], STUFF.steel)
  }
  somebody(model, dig(0.25, 0.55), 0.8)
  somebody(model, dig(1.5, 0.35), -1)
  lampPost(model, dig(1.55, 0.7), 1.5, 0.3, -2)
  // the substation
  const station = (x: number, z: number, up = 0) => on('station', x, z, up)
  for (const [x, tone] of [[-1.1, 0.1], [0.05, 0.35]] as const) {
    model.box(station(x, 0.7), [0.62, 0.5, 0.42], STUFF.steel, { tone })
    for (const side of [-0.14, 0, 0.14]) model.tube(station(x + side, 0.7, 0.6), 0.035, 0.2, STUFF.white, { along: 'y', sides: 6 })
    for (const side of [-1, 1]) for (let i = 0; i < 5; i += 1) model.box(station(x - 0.24 + i * 0.12, 0.7 + side * 0.25, 0.06), [0.03, 0.36, 0.07], STUFF.steel, { tone: tone + 0.2 })
  }
  for (const x of [-1.75, 0.75]) {
    for (const z of [1.25, 1.45]) model.box(station(x, z), [0.05, 1.5, 0.05], STUFF.steel)
  }
  model.box(station(-0.5, 1.35, 1.42), [2.6, 0.07, 0.25], STUFF.steel)
  for (const x of [-1.2, -0.5, 0.2]) model.tube(station(x, 1.35, 1.26), 0.03, 0.3, STUFF.white, { along: 'y', sides: 6 })
  somebody(model, station(0.6, 0.25), 0.5)
  lampPost(model, station(1.35, 0.9), 1.5, 0.3, -2.4)
  // the pit
  const pit = (x: number, z: number, up = 0) => on('pit', x, z, up)
  cone(model, pit(1.9, 0.9), 1.05, 0.8, STUFF.earth, 0.75)
  cone(model, pit(0.6, 1.65), 0.8, 0.6, STUFF.earth, 0.35)
  cone(model, pit(-2.2, 1.2), 0.9, 0.66, STUFF.earth, 0.55)
  model.box(pit(-1.2, 1.7), [0.8, 0.9, 0.7], STUFF.steel, { tone: 0.3, slim: [1, 0.7] })
  somebody(model, pit(0.75, -0.3), 1.1)
  lampPost(model, pit(-0.9, 0.2), 1.6, 0.3, 1.2)
}

function town(model: Model, rng: () => number): void {
  const taken: Spot[] = []
  const build = (x: number, z: number, turn: number) => {
    const size: Point = [0.8 + rng() * 0.35, 0.55 + rng() * 0.3, 1.1 + rng() * 0.6]
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 1.75) || roadNear(x, z).far < 1.05) return
    if ((['dig', 'yard', 'pit', 'station'] as const).some(name => outside(PLACES[name], x, z) < 0.8)) return
    const heights = [[0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].map(([a, b]) => topAt(x + a!, z + b!))
    if (Math.max(...heights) - Math.min(...heights) > 2.1 * STEP || Math.min(...heights) < WATER + 0.2) return
    taken.push([x, z])
    const at: Point = [x, Math.min(...heights), z]
    const high: Point = [size[0], size[1] + Math.max(...heights) - at[1], size[2]]
    model.house(at, high, 0.3 + rng() * 0.15, turn, rng())
    windows(model, [x, at[1] + high[1] - size[1], z], size, turn, rng)
  }
  const along = (road: keyof typeof ROADS, from: number, to: number, every: number, chance: number) => {
    const { line } = ROADS[road]
    for (let index = 2; index < line.length - 2; index += every) {
      const [x, z] = line[index]!
      if (x < from || x > to) continue
      const [dx, dz] = [line[index + 1]![0] - line[index - 1]![0], line[index + 1]![1] - line[index - 1]![1]]
      const long = Math.hypot(dx, dz)
      for (const side of [-1, 1]) {
        if (rng() > chance) continue
        const by = side * (1.35 + rng() * 0.5)
        build(x + dz / long * by, z - dx / long * by, Math.atan2(dx, dz) + (rng() < 0.3 ? Math.PI / 2 : 0))
      }
    }
  }
  along('mill', 12, 22, 3, 0.9)
  along('highway', 12, 26, 5, 0.75)
  along('quarry', 12, 18, 5, 0.6)
  along('highway', -20, 6, 13, 0.4)
  along('river', -12, 0, 9, 0.4)
  // one tower, so that it is a town
  const [x, z]: Spot = [19.9, 7.9]
  const y = topAt(x, z)
  model.box([x, y, z], [0.62, 1.7, 0.62], STUFF.white)
  model.box([x, y + 1.7, z], [0.74, 0.95, 0.74], STUFF.roof, { slim: [0.04, 0.04] })
  model.house([x, y, z + 1.15], [0.95, 0.85, 1.7], 0.5, 0, 0.5)
}

export interface Things {
  mesh: Mesh
  // x, y, z, size and tone of each tree
  trees: Float32Array
  lamps: readonly Point[]
}

export function put(): Things {
  const rng = random(11)
  const model = new Model()
  LAMPS.length = 0
  pave(model)
  bridge(model)
  yard(model, rng)
  works(model)
  town(model, rng)

  const trees: number[] = []
  const grow = random(5)
  for (let tries = 0; tries < 9000 && trees.length < 5 * 900; tries += 1) {
    const [x, z] = [-30 + grow() * 64, -12 + grow() * 56]
    // woods, not a sprinkle
    const wood = Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) + Math.sin(z * 0.37 + 2 + Math.sin(x * 0.19) * 1.9)
    if (wood < 0.45 + grow() * 0.9) continue
    if (roadNear(x, z).far < 1.15 || Object.values(PLACES).some(place => outside(place, x, z) < 0.7)) continue
    const height = landAt(x, z)
    if (height < WATER + 0.45) continue
    trees.push(x, Math.floor(height / STEP) * STEP, z, 0.62 + grow() * 0.62, grow())
  }
  return { mesh: model.done(), trees: Float32Array.from(trees), lamps: [...LAMPS] }
}

// a fir made of two paper cones. about as wide as high as 0.5 to 1
export function fir(): Mesh {
  const model = new Model()
  const sides = 7
  for (const [radius, low, high] of [[0.27, 0.1, 0.72], [0.2, 0.42, 1]] as const) {
    const slope = Math.hypot(radius, high - low)
    for (let i = 0; i < sides; i += 1) {
      const [a, b] = [i, i + 1].map(n => n / sides * 2 * Math.PI) as [number, number]
      const m = (a + b) / 2
      const n = (angle: number): Point => [Math.cos(angle) * (high - low) / slope, radius / slope, Math.sin(angle) * (high - low) / slope]
      const first = model.point([Math.cos(a) * radius, low, Math.sin(a) * radius], n(a), STUFF.tree, 0)
      model.point([Math.cos(b) * radius, low, Math.sin(b) * radius], n(b), STUFF.tree, 0)
      model.point([0, high, 0], n(m), STUFF.tree, 1)
      model.triangle(first, first + 1, first + 2)
    }
  }
  model.box([0, 0, 0], [0.05, 0.14, 0.05], STUFF.earth, { tone: 0.2 })
  return model.done()
}

// a truck looks towards z, and is a unit and a half long
function cab(model: Model): void {
  model.box([0, 0.13, -0.02], [0.3, 0.07, 1.46], STUFF.dark)
  model.box([0, 0.17, 0.53], [0.4, 0.2, 0.4], STUFF.paint)
  model.box([0, 0.37, 0.5], [0.39, 0.2, 0.33], STUFF.dark, { slim: [0.94, 0.86] })
  model.box([0, 0.57, 0.485], [0.385, 0.035, 0.3], STUFF.paint)
  model.box([0, 0.15, 0.735], [0.36, 0.08, 0.02], STUFF.steel, { tone: 0.4 })
  for (const side of [-1, 1]) {
    model.box([side * 0.14, 0.22, 0.733], [0.07, 0.05, 0.012], STUFF.lamp)
    model.box([side * 0.15, 0.17, -0.755], [0.06, 0.045, 0.012], STUFF.brake)
    for (const z of [0.52, -0.3, -0.56]) model.tube([side * 0.165, 0.11, z], 0.11, 0.09, STUFF.dark, { along: 'x', sides: 12, end: STUFF.steel })
  }
  model.box([0, 0.605, 0.46], [0.16, 0.045, 0.06], STUFF.beacon, { tone: 1 })
}

export function hydrovac(): Mesh {
  const model = new Model()
  cab(model)
  model.box([0, 0.2, -0.24], [0.42, 0.1, 1], STUFF.steel, { tone: 0.5 })
  model.tube([0, 0.46, -0.27], 0.2, 0.86, STUFF.white, { sides: 18, end: STUFF.paint })
  for (const z of [-0.55, 0.02]) model.tube([0, 0.46, z], 0.207, 0.035, STUFF.steel, { sides: 18 })
  // the boom over the tank, and the hose at its end
  model.box([0, 0.69, -0.12], [0.075, 0.075, 1.02], STUFF.paint)
  model.tube([0, 0.4, -0.76], 0.05, 0.6, STUFF.dark, { along: 'y', sides: 8 })
  model.box([0, 0.66, 0.28], [0.12, 0.05, 0.12], STUFF.steel)
  return model.done()
}

export function hauler(): Mesh {
  const model = new Model()
  cab(model)
  // a body that is wider at the top, with gravel in it
  const [low, high]: Point[][] = [[[-0.19, 0.2, -0.76], [0.19, 0.2, -0.76], [0.19, 0.2, 0.26], [-0.19, 0.2, 0.26]], [[-0.225, 0.56, -0.8], [0.225, 0.56, -0.8], [0.225, 0.56, 0.3], [-0.225, 0.56, 0.3]]]
  ;([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).forEach(([nx, nz], side) => {
    const next = (side + 1) % 4
    model.face([low![side]!, low![next]!, high![next]!, high![side]!], [nx, 0, nz], STUFF.paint)
  })
  model.face(high!, [0, 1, 0], STUFF.steel, 0.4)
  model.box([0, 0.55, -0.25], [0.37, 0.09, 0.98], STUFF.earth, { tone: 0.6, slim: [0.55, 0.75] })
  return model.done()
}
