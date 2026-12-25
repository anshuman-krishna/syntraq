// triangles, and what each of them is made of. colours come later, from the stylesheet
export const STUFF = {
  card: 0, edge: 1, road: 2, line: 3, white: 4, roof: 5, dark: 6, paint: 7, beacon: 8, window: 9, lamp: 10, tree: 11, steel: 12, earth: 13, brake: 14, water: 15,
} as const
export type Stuff = typeof STUFF[keyof typeof STUFF]
export type Point = readonly [x: number, y: number, z: number]

// x, y, z as floats, then the normal and the material as bytes, and one more number in between
export const POINT_BYTES = 20

export interface Mesh {
  points: ArrayBuffer
  corners: Uint32Array
}

export class Model {
  private readonly at: number[] = []
  private readonly rest: number[] = []
  private readonly corners: number[] = []

  point([x, y, z]: Point, [nx, ny, nz]: Point, stuff: Stuff, tone = 0): number {
    this.at.push(x, y, z)
    this.rest.push(nx, ny, nz, stuff, tone)
    return this.at.length / 3 - 1
  }

  triangle(a: number, b: number, c: number): void {
    this.corners.push(a, b, c)
  }

  // corners in a row, anywhere on a flat face
  face(corners: readonly Point[], normal: Point, stuff: Stuff, tone = 0): void {
    const first = corners.map(corner => this.point(corner, normal, stuff, tone))[0]!
    for (let i = 1; i < corners.length - 1; i += 1) this.triangle(first, first + i, first + i + 1)
  }

  // a box standing on `at`, turned around its middle. slim is how much of its length and width is left at the top
  box(at: Point, size: Point, stuff: Stuff, { turn = 0, tone = 0, slim = [1, 1], top = stuff }: { turn?: number, tone?: number, slim?: readonly [number, number], top?: Stuff } = {}): void {
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const [w, h, d] = [size[0] / 2, size[1], size[2] / 2]
    const put = (x: number, y: number, z: number): Point => [at[0] + x * cos + z * sin, at[1] + y, at[2] - x * sin + z * cos]
    const ring = (y: number, sx: number, sz: number): Point[] => [put(-w * sx, y, -d * sz), put(w * sx, y, -d * sz), put(w * sx, y, d * sz), put(-w * sx, y, d * sz)]
    const [low, high] = [ring(0, 1, 1), ring(h, slim[0], slim[1])]
    this.face(high, [0, 1, 0], top, tone)
    for (let side = 0; side < 4; side += 1) {
      const next = (side + 1) % 4
      const [nx, nz] = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[side]!
      this.face([low[side]!, low[next]!, high[next]!, high[side]!], [nx * cos + nz * sin, 0, -nx * sin + nz * cos], stuff, tone)
    }
  }

  // a house with a pitched roof along its length
  house(at: Point, [wide, high, long]: Point, pitch: number, turn: number, tone = 0): void {
    this.box(at, [wide, high, long], STUFF.white, { turn, tone })
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const put = (x: number, y: number, z: number): Point => [at[0] + x * cos + z * sin, at[1] + y, at[2] - x * sin + z * cos]
    const [w, l] = [wide / 2 + 0.06, long / 2 + 0.06]
    const slope = Math.hypot(w, pitch)
    for (const side of [-1, 1] as const) {
      const normal: Point = [side * pitch / slope * cos, w / slope, -side * pitch / slope * sin]
      this.face([put(side * w, high - 0.03, -l), put(side * w, high - 0.03, l), put(0, high + pitch, l), put(0, high + pitch, -l)], normal, STUFF.roof, tone)
    }
    for (const end of [-1, 1] as const) this.face([put(-w + 0.06, high, end * long / 2), put(w - 0.06, high, end * long / 2), put(0, high + pitch, end * long / 2)], [end * sin, 0, end * cos], STUFF.white, tone)
  }

  // lying along z, or standing up
  tube(at: Point, radius: number, long: number, stuff: Stuff, { along = 'z', sides = 14, tone = 0, end = stuff }: { along?: 'x' | 'y' | 'z', sides?: number, tone?: number, end?: Stuff } = {}): void {
    const put = (a: number, b: number, c: number): Point => along === 'z' ? [a, b, c] : along === 'y' ? [a, c, b] : [c, a, b]
    const move = (p: Point): Point => [at[0] + p[0], at[1] + p[1], at[2] + p[2]]
    const ring = (c: number, stuff_: Stuff, flat?: Point) => Array.from({ length: sides + 1 }, (_, i) => {
      const angle = i / sides * 2 * Math.PI
      const out = put(Math.cos(angle), Math.sin(angle), 0)
      return this.point(move(put(Math.cos(angle) * radius, Math.sin(angle) * radius, c)), flat ?? out, stuff_, tone)
    })
    const [near, far] = [ring(-long / 2, stuff), ring(long / 2, stuff)]
    for (let i = 0; i < sides; i += 1) {
      this.triangle(near[i]!, near[i + 1]!, far[i]!)
      this.triangle(far[i]!, near[i + 1]!, far[i + 1]!)
    }
    for (const side of [-1, 1] as const) {
      const cap = ring(side * long / 2, end, put(0, 0, side))
      for (let i = 1; i < sides - 1; i += 1) this.triangle(cap[0]!, cap[i]!, cap[i + 1]!)
    }
  }

  get size(): number {
    return this.corners.length / 3
  }

  done(): Mesh {
    const count = this.at.length / 3
    const points = new ArrayBuffer(count * POINT_BYTES)
    const floats = new Float32Array(points)
    const signed = new Int8Array(points)
    const bytes = new Uint8Array(points)
    for (let i = 0; i < count; i += 1) {
      floats.set([this.at[i * 3]!, this.at[i * 3 + 1]!, this.at[i * 3 + 2]!], i * 5)
      const from = i * POINT_BYTES + 12
      for (let axis = 0; axis < 3; axis += 1) signed[from + axis] = Math.round(this.rest[i * 5 + axis]! * 127)
      bytes[from + 4] = this.rest[i * 5 + 3]!
      bytes[from + 5] = Math.round(Math.min(1, Math.max(0, this.rest[i * 5 + 4]!)) * 255)
    }
    return { points, corners: Uint32Array.from(this.corners) }
  }
}
