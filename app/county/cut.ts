import { EDGE, landAt, STEP } from './land'
import { Model, STUFF, type Mesh, type Point } from './model'

type Corner = readonly [x: number, z: number, height: number]

// what is left of a flat shape above or below a height
function trim(shape: readonly Corner[], height: number, above: boolean): Corner[] {
  const kept: Corner[] = []
  const inside = (corner: Corner) => above ? corner[2] >= height : corner[2] < height
  shape.forEach((here, index) => {
    const next = shape[(index + 1) % shape.length]!
    if (inside(here)) kept.push(here)
    if (inside(here) !== inside(next)) kept.push(cross(here, next, height))
  })
  return kept
}
const cross = (a: Corner, b: Corner, height: number): Corner => {
  const t = (height - a[2]) / (b[2] - a[2])
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, height]
}

// as far as a wall of card darkens the sheet it stands on
const SHADE = 0.9

// the hills as somebody with a knife would make them: one sheet of card per layer, cut along its
// contour line and glued on the one below. a sheet knows how far it is to the next one (its
// tone), because that is where it gets dark
export function cutLand(gap: number, land: (x: number, z: number) => number = landAt, edge: { left: number, right: number, near: number, far: number } = EDGE): Mesh {
  const wide = Math.round((edge.right - edge.left) / gap)
  const deep = Math.round((edge.far - edge.near) / gap)
  const heights = new Float32Array((wide + 1) * (deep + 1))
  const x = (i: number) => edge.left + i * gap
  const z = (j: number) => edge.near + j * gap
  for (let j = 0; j <= deep; j += 1) {
    for (let i = 0; i <= wide; i += 1) heights[j * (wide + 1) + i] = land(x(i), z(j))
  }
  const height = (i: number, j: number) => heights[Math.min(deep, Math.max(0, j)) * (wide + 1) + Math.min(wide, Math.max(0, i))]!
  // how steep it is, per unit
  const lean = (px: number, pz: number): readonly [number, number] => {
    const [fi, fj] = [(px - edge.left) / gap, (pz - edge.near) / gap]
    const [i, j] = [Math.floor(fi), Math.floor(fj)]
    const [u, v] = [fi - i, fj - j]
    const one = (across: boolean) => {
      const at = (a: number, b: number) => across ? height(a + 1, b) - height(a - 1, b) : height(a, b + 1) - height(a, b - 1)
      return ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v) / 2 / gap
    }
    return [one(true), one(false)]
  }
  const down = (px: number, pz: number): Point => {
    const [dx, dz] = lean(px, pz)
    const long = Math.hypot(dx, dz) || 1
    return [-dx / long, 0, -dz / long]
  }
  // from here to the foot of the next sheet
  const room = (px: number, pz: number, h: number, sheet: number) => ((sheet + 1) * STEP - h) / (Math.hypot(...lean(px, pz)) + 0.02) / SHADE

  const model = new Model()
  const up: Point = [0, 1, 0]
  const level = (h: number) => Math.floor(h / STEP)
  const shared = new Int32Array(heights.length).fill(-1)
  const corner = (i: number, j: number) => {
    const at = j * (wide + 1) + i
    if (shared[at] === -1) {
      const h = heights[at]!
      shared[at] = model.point([x(i), level(h) * STEP, z(j)], up, STUFF.card, room(x(i), z(j), h, level(h)))
    }
    return shared[at]!
  }

  for (let j = 0; j < deep; j += 1) {
    for (let i = 0; i < wide; i += 1) {
      const [a, b, c, d] = [height(i, j), height(i + 1, j), height(i + 1, j + 1), height(i, j + 1)]
      const [low, high] = [level(Math.min(a, b, c, d)), level(Math.max(a, b, c, d))]
      if (low === high) {
        const [pa, pb, pc, pd] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]
        model.triangle(pa, pb, pc)
        model.triangle(pa, pc, pd)
        continue
      }
      const [ca, cb, cc, cd]: Corner[] = [[x(i), z(j), a], [x(i + 1), z(j), b], [x(i + 1), z(j + 1), c], [x(i), z(j + 1), d]]
      // the diagonal that runs along the contour, not across it
      const halves = Math.abs(a - c) < Math.abs(b - d) ? [[ca!, cb!, cc!], [ca!, cc!, cd!]] : [[ca!, cb!, cd!], [cb!, cc!, cd!]]
      for (const half of halves) {
        const [from, to] = [level(Math.min(...half.map(p => p[2]))), level(Math.max(...half.map(p => p[2])))]
        for (let k = from; k <= to; k += 1) {
          const sheet = trim(trim(half, k * STEP, true), (k + 1) * STEP, false)
          if (sheet.length > 2) {
            const first = sheet.map(([px, pz, h]) => model.point([px, k * STEP, pz], up, STUFF.card, room(px, pz, h, k)))[0]!
            for (let n = 1; n < sheet.length - 1; n += 1) model.triangle(first, first + n, first + n + 1)
          }
          if (k === from) continue
          // the cut itself
          const line = half.flatMap((p, n) => {
            const q = half[(n + 1) % 3]!
            return (p[2] >= k * STEP) !== (q[2] >= k * STEP) ? [cross(p, q, k * STEP)] : []
          })
          if (line.length !== 2) continue
          const [p, q] = line as [Corner, Corner]
          const [np, nq] = [down(p[0], p[1]), down(q[0], q[1])]
          const low_ = model.point([p[0], (k - 1) * STEP, p[1]], np, STUFF.edge, 0)
          model.point([q[0], (k - 1) * STEP, q[1]], nq, STUFF.edge, 0)
          model.point([p[0], k * STEP, p[1]], np, STUFF.edge, 1)
          model.point([q[0], k * STEP, q[1]], nq, STUFF.edge, 1)
          model.triangle(low_, low_ + 1, low_ + 2)
          model.triangle(low_ + 2, low_ + 1, low_ + 3)
        }
      }
    }
  }
  return model.done()
}
