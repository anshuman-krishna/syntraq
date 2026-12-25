import type { Point } from './model'

// where the camera stands while the page scrolls

export interface Shot {
  eye: Point
  look: Point
  // the angle it sees from left to right, on a screen that is 16 wide and 10 high
  spread: number
  // where on the screen `look` ends up, from the top left, 0 to 1
  goal: readonly [number, number]
}
export interface Screen {
  width: number
  height: number
}
export interface View extends Shot {
  // columns, the way webgl wants them
  matrix: Float32Array
}

const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Point): Point => {
  const long = Math.hypot(...a)
  return [a[0] / long, a[1] / long, a[2] / long]
}
// x to the right, y up, z away: what is right of somebody is up × forward
const frame = (eye: Point, look: Point) => {
  const ahead = unit(minus(look, eye))
  const right = unit(cross([0, 1, 0], ahead))
  return { ahead, right, up: cross(ahead, right) }
}

const NEAR = 1
const FAR = 160

export function matrixOf({ eye, look, spread, goal }: Shot, { width, height }: Screen): Float32Array {
  const { ahead, right, up } = frame(eye, look)
  // a narrow screen sees less to the sides and more above and below, but not all of it
  const wide = Math.tan(spread / 2) * Math.min(1, Math.max(0.52, (width / height / 1.6) ** 0.62))
  const [sx, sy] = [1 / wide, width / height / wide]
  const [tx, ty] = [goal[0] * 2 - 1, 1 - goal[1] * 2]
  const [a, b] = [(FAR + NEAR) / (FAR - NEAR), -2 * FAR * NEAR / (FAR - NEAR)]
  const rows = [
    [...right.map((value, i) => value * sx + ahead[i]! * tx), -dot(right, eye) * sx - dot(ahead, eye) * tx],
    [...up.map((value, i) => value * sy + ahead[i]! * ty), -dot(up, eye) * sy - dot(ahead, eye) * ty],
    [...ahead.map(value => value * a), -dot(ahead, eye) * a + b],
    [...ahead, -dot(ahead, eye)],
  ]
  return Float32Array.from([0, 1, 2, 3].flatMap(column => rows.map(row => row[column]!)))
}

// the light comes in parallel, onto a square of the land
export function lightMatrix(from: Point, middle: Point, reach: number, dots: number): Float32Array {
  const { ahead, right, up } = frame(from, [0, 0, 0])
  const deep = 70
  // whole dots only, or the edges of every shadow would crawl while the camera moves
  const dot_ = 2 * reach / dots
  const whole = (value: number) => Math.round(value / dot_) * dot_
  const [cx, cy, cz] = [whole(dot(right, middle)), whole(dot(up, middle)), dot(ahead, middle)]
  const rows = [
    [...right.map(value => value / reach), -cx / reach],
    [...up.map(value => value / reach), -cy / reach],
    [...ahead.map(value => value / deep), -cz / deep],
    [0, 0, 0, 1],
  ]
  return Float32Array.from([0, 1, 2, 3].flatMap(column => rows.map(row => row[column]!)))
}

// where a point of the county is on the screen, in css pixels. null when it is behind the camera
export function onScreen(matrix: Float32Array, [x, y, z]: Point, { width, height }: Screen): { x: number, y: number } | null {
  const row = (r: number) => matrix[r]! * x + matrix[4 + r]! * y + matrix[8 + r]! * z + matrix[12 + r]!
  const w = row(3)
  return w <= NEAR ? null : { x: (row(0) / w + 1) / 2 * width, y: (1 - row(1) / w) / 2 * height }
}
