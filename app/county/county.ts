import type { Built } from './build.worker'
import { program, SMALL, timeOf } from './gl'
import { EDGE, WATER } from './land'
import { POINT_BYTES, STUFF, type Mesh, type Point } from './model'
import { poseOn, ROUTES, type Pose } from './routes'
import { FRAGMENT, SHADOW_FRAGMENT, SHADOW_VERTEX, VERTEX } from './shaders'
import { lightMatrix, matrixOf, type Screen, type Shot, type View } from './view'

export interface TruckState {
  far: number
  home: number
  // somebody is in it
  out: boolean
  // it is in a clash
  bad: boolean
}
export interface Moment {
  minute: number
  trucks: readonly TruckState[]
  shot: Shot
  veil: Veil
}
// where the picture steps back behind the words: how far to the right, how far up from the
// bottom, how soft and how much
export type Veil = readonly [right: number, up: number, soft: number, much: number]
export interface County {
  // one picture for each part of the page, and nothing in between
  readonly still: boolean
  fit(screen: Screen): void
  // something may have changed. only needed while the pictures are still
  draw(): void
  // from here on the pictures are still
  rest(): void
  destroy(): void
}

type Colour = [number, number, number]
const linear = (value: number) => value ** 2.2

// the stylesheet decides about colours. only an element knows what one of them is right now
const read = (element: HTMLElement, name: string): Colour => {
  element.style.color = `var(${name})`
  const [r = 0, g = 0, b = 0] = (getComputedStyle(element).color.match(/[\d.]+/g) ?? []).map(Number)
  element.style.color = ''
  return [linear(r / 255), linear(g / 255), linear(b / 255)]
}

const DAY = { sun: [1.02, 0.93, 0.76], sky: [0.4, 0.465, 0.51], ground: [0.2, 0.205, 0.2] }
const NIGHT = { sun: [0.42, 0.56, 0.7], sky: [0.19, 0.26, 0.3], ground: [0.07, 0.09, 0.1] }

function cut(gap: number): Promise<Built> {
  const worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Built>((resolve, reject) => {
    worker.addEventListener('message', ({ data }) => resolve(data), { once: true })
    worker.addEventListener('error', () => reject(new Error('the county could not be built')), { once: true })
    worker.postMessage(gap)
  }).finally(() => worker.terminate())
}

export async function createCounty(canvas: HTMLCanvasElement, { calm, tick, moved, tired }: {
  // somebody asked for less motion
  calm: boolean
  // asked before every picture, with the seconds since the one before
  tick: (seconds: number, still: boolean) => Moment
  // where the trucks are now, or null while the next picture isn't there yet
  moved: (view: View | null, trucks: readonly Point[]) => void
  // the device can't keep up, from here on the pictures are still
  tired: () => void
}): Promise<County | null> {
  const wish: WebGLContextAttributes = { antialias: true, alpha: false, powerPreference: 'low-power' }
  // without a graphics chip a browser draws by itself, which takes far too long to move
  const quick = canvas.getContext('webgl2', { ...wish, failIfMajorPerformanceCaveat: true })
  const context = quick ?? canvas.getContext('webgl2', wish)
  if (!context) return null
  const gl = context
  let still = calm
  const small = Math.min(innerWidth, innerHeight) < 600
  const built = await cut(small || !quick ? 0.5 : 0.4)

  const buffers: WebGLBuffer[] = []
  const buffer = (kind: number, data: AllowSharedBufferSource) => {
    const made = gl.createBuffer()
    buffers.push(made)
    gl.bindBuffer(kind, made)
    gl.bufferData(kind, data, gl.STATIC_DRAW)
  }
  interface Shape { array: WebGLVertexArrayObject, count: number, times: number }
  const shapes: Shape[] = []
  // `many` is x, y, z, size, heading, tilt and a number of its own for each copy
  const shape = ({ points, corners }: Mesh, many?: Float32Array): Shape => {
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    buffer(gl.ARRAY_BUFFER, points)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, POINT_BYTES, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, POINT_BYTES, 12)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, false, POINT_BYTES, 16)
    if (many) {
      buffer(gl.ARRAY_BUFFER, many)
      for (const [index, size, at] of [[3, 4, 0], [4, 3, 16]] as const) {
        gl.enableVertexAttribArray(index)
        gl.vertexAttribPointer(index, size, gl.FLOAT, false, 28, at)
        gl.vertexAttribDivisor(index, 1)
      }
    }
    buffer(gl.ELEMENT_ARRAY_BUFFER, corners)
    const made = { array, count: corners.length, times: many ? many.length / 7 : 0 }
    shapes.push(made)
    return made
  }
  const water = new Float32Array([EDGE.left, WATER, EDGE.near, 0, 0, EDGE.right, WATER, EDGE.near, 0, 0, EDGE.right, WATER, EDGE.far, 0, 0, EDGE.left, WATER, EDGE.far, 0, 0])
  const waterBytes = new Uint8Array(water.buffer)
  for (let i = 0; i < 4; i += 1) waterBytes.set([0, 127, 0, 0, STUFF.water, 0], i * POINT_BYTES + 12)
  const land = shape(built.land)
  const things = shape(built.things)
  const river = shape({ points: water.buffer, corners: new Uint32Array([0, 1, 2, 0, 2, 3]) })
  const trees = shape(built.fir, Float32Array.from({ length: built.trees.length / 5 * 7 }, (_, index) => {
    const [tree, part] = [Math.floor(index / 7) * 5, index % 7]
    return part < 4 ? built.trees[tree + part]! : part === 4 ? built.trees[tree + 4]! * 6.283 : part === 5 ? 0 : built.trees[tree + 4]!
  }))
  const [hydrovac, hauler] = built.trucks.map(mesh => shape(mesh)) as [Shape, Shape]
  const fleet = [hydrovac, hydrovac, hauler] as const
  gl.bindVertexArray(null)

  const dots = small || !quick ? 1536 : 3072
  const shadow = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, shadow)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, dots, dots)
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value)
  const darkroom = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, darkroom)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const throwing = program(gl, SHADOW_VERTEX, SHADOW_FRAGMENT)
  const showing = program(gl, VERTEX, FRAGMENT)

  const recoloured = () => ({ paper: read(canvas, '--paper'), ink: read(canvas, '--ink'), accent: read(canvas, '--accent'), warn: read(canvas, '--warn'), bad: read(canvas, '--bad') })
  let colours = recoloured()
  // dark is when the page is darker than its words
  const isNight = () => colours.paper[1] < colours.ink[1]
  let night = isNight() ? 1 : 0

  let screen: Screen | null = null
  // what the shadows, the whole picture and the signs on it were last drawn for
  let shaded = ''
  let drawn = ''
  let signed = -1
  // a picture takes a while here, so it waits until nothing has changed for a moment
  let slow = false
  let soon: ReturnType<typeof setTimeout> | undefined
  let next = 0
  let quality = 1
  // a still picture may take a moment, but not longer than that
  let most = Infinity
  let lean = [0, 0]
  let leaning = [0, 0]
  let frame = 0
  let last = 0
  let late = 0
  let early = 0
  let raises = 0
  let turned = 0

  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  function draw(seconds: number, again = seconds === 0, rested = false): void {
    if (!screen) return
    const { minute, trucks, shot, veil } = tick(seconds, still)
    if (trucks.some(({ out }) => out)) turned = (turned + seconds * 6.4) % (2 * Math.PI)
    // nothing moves when nobody is out, the clock is stopped and the page stays where it is
    const all = [minute, turned, night, ...lean, ...shot.eye, ...shot.look, ...shot.goal, shot.spread, ...veil, ...trucks.flatMap(({ far, home, out, bad }) => [far, home, +out, +bad])].join()
    const same = !again && all === drawn
    if (same && signed === scrollY) return
    clearTimeout(soon)
    cancelAnimationFrame(next)
    if (!same && !again && slow && !rested) {
      // where frames take longer than that, the news of a scroll comes with the next one
      soon = setTimeout(() => {
        next = requestAnimationFrame(() => draw(0, false, true))
      }, 140)
      signed = -1
      return moved(null, [])
    }
    drawn = all
    signed = scrollY
    const poses = trucks.map((truck, index) => poseOn(ROUTES[index]!, truck.far, truck.home))
    const eye: Point = [shot.eye[0] + lean[0]!, shot.eye[1] + lean[1]!, shot.eye[2]]
    const view: View = { ...shot, eye, matrix: matrixOf({ ...shot, eye }, screen) }
    if (!same) paint({ minute, trucks, shot, veil }, view, poses)
    moved(view, poses.map(({ at }) => at))
  }

  function paint({ minute, trucks, shot, veil }: Moment, { eye, matrix }: View, poses: readonly Pose[]): void {
    // a lamp on an arm goes around the table from one end of the day to the other
    const t = Math.min(1, Math.max(0, (minute - 300) / 1140))
    const round = mix(mix(1.25, -1.2, t), 0.75, night)
    const high = mix(0.42 + 0.36 * Math.sin(t * Math.PI), 0.7, night)
    const sunAt: Point = [Math.sin(round) * Math.cos(high), Math.sin(high), Math.cos(round) * Math.cos(high)]
    const far = Math.hypot(shot.look[0] - eye[0], shot.look[1] - eye[1], shot.look[2] - eye[2])
    const reach = Math.min(34, Math.max(9, far * 1.15))
    const light = lightMatrix(sunAt, shot.look, reach, dots)

    const everything = () => {
      gl.vertexAttrib4f(3, 0, 0, 0, 1)
      gl.vertexAttrib3f(4, 0, 0, -1)
      for (const { array, count } of [land, things]) {
        gl.bindVertexArray(array)
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0)
      }
      gl.bindVertexArray(trees.array)
      gl.drawElementsInstanced(gl.TRIANGLES, trees.count, gl.UNSIGNED_INT, 0, trees.times)
      poses.forEach(({ at, heading, climb }, index) => {
        gl.vertexAttrib4f(3, ...at, 1)
        gl.vertexAttrib3f(4, heading, climb, index)
        gl.bindVertexArray(fleet[index]!.array)
        gl.drawElements(gl.TRIANGLES, fleet[index]!.count, gl.UNSIGNED_INT, 0)
      })
    }

    gl.enable(gl.DEPTH_TEST)
    const scene = [...light, ...poses.flatMap(({ at, heading }) => [...at, heading])].join()
    if (scene !== shaded) {
      shaded = scene
      gl.bindFramebuffer(gl.FRAMEBUFFER, darkroom)
      gl.viewport(0, 0, dots, dots)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      throwing.use()
      gl.uniformMatrix4fv(throwing.at('uLight'), false, light)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.5, 3)
      everything()
      gl.disable(gl.POLYGON_OFFSET_FILL)
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(...(colours.paper.map(value => value ** (1 / 2.2)) as Colour), 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    showing.use()
    const part = (day: readonly number[], dusk: readonly number[]) => day.map((value, index) => mix(value, dusk[index]!, night)) as Colour
    gl.uniformMatrix4fv(showing.at('uView'), false, matrix)
    gl.uniformMatrix4fv(showing.at('uLight'), false, light)
    gl.uniform1i(showing.at('uShadow'), 0)
    gl.bindTexture(gl.TEXTURE_2D, shadow)
    gl.uniform1f(showing.at('uDots'), dots)
    gl.uniform3f(showing.at('uEye'), ...eye)
    gl.uniform3f(showing.at('uSunAt'), ...sunAt)
    // the lower the lamp, the closer it is held, so that level ground is always as bright
    gl.uniform3f(showing.at('uSun'), ...part(DAY.sun.map(value => value * 0.64 / Math.sin(high)), NIGHT.sun))
    gl.uniform3f(showing.at('uSky'), ...part(DAY.sky, NIGHT.sky))
    gl.uniform3f(showing.at('uGround'), ...part(DAY.ground, NIGHT.ground))
    gl.uniform1f(showing.at('uNight'), night)
    gl.uniform3f(showing.at('uPaper'), ...colours.paper)
    // card is white by day, and at night a bit brighter than the page it lies on
    gl.uniform3f(showing.at('uCard'), ...part([0.93, 0.95, 0.93], [0.075, 0.093, 0.085]))
    gl.uniform3f(showing.at('uInk'), ...part(colours.ink, [0.004, 0.006, 0.005]))
    gl.uniform3f(showing.at('uAccent'), ...colours.accent)
    gl.uniform3f(showing.at('uWarn'), ...colours.warn)
    gl.uniform3f(showing.at('uBad'), ...colours.bad)
    gl.uniform3fv(showing.at('uLamps'), built.lamps.flat())
    gl.uniform4fv(showing.at('uTrucks'), poses.flatMap(({ at, heading }) => [...at, heading]))
    gl.uniform4fv(showing.at('uBlink'), trucks.flatMap(({ out, bad, far: gone }, index) => [bad ? 1.4 : out && gone > 0.97 ? 1 : 0, turned + index * 2.1, bad ? 1 : 0, out ? 1 : 0]))
    gl.uniform4f(showing.at('uFade'), 44, 66, 21, 29)
    gl.uniform4f(showing.at('uVeil'), ...veil)
    gl.uniform2f(showing.at('uScreen'), canvas.width, canvas.height)
    everything()
    gl.vertexAttrib4f(3, 0, 0, 0, 1)
    gl.vertexAttrib3f(4, 0, 0, -1)
    gl.bindVertexArray(river.array)
    gl.drawElements(gl.TRIANGLES, river.count, gl.UNSIGNED_INT, 0)
    gl.bindVertexArray(null)
  }

  function step(now: number): void {
    frame = requestAnimationFrame(step)
    const took = last === 0 ? 16 : now - last
    // sixty pictures a second are plenty for a truck
    if (took < 11) return
    last = now
    // a phone that saves its battery draws thirty times a second, and that isn't late
    late = took > 42 ? late + (took > 100 ? 3 : 1) : Math.max(0, late - 0.5)
    early = took < 22 ? early + 1 : 0
    // fewer dots first. if that doesn't help for a while either, the pictures stop moving
    if (late > (quality < 0.5 ? 45 : 8)) {
      if (quality < 0.5) {
        slow = true
        return rest()
      }
      late = 0
      quality *= 0.75
      size()
    }
    // it may have been busy with something else
    else if (quality < 1 && early > 180 && raises < 4) {
      early = 0
      raises += 1
      quality = Math.min(1, quality / 0.75)
      size()
    }
    const seconds = Math.min(0.05, took / 1000)
    const near = (value: number, goal: number, speed: number) => (Math.abs(goal - value) < 1e-3 ? goal : value + (goal - value) * (1 - Math.exp(-seconds * speed)))
    lean = lean.map((value, index) => near(value, leaning[index]!, 4))
    night = near(night, isNight() ? 1 : 0, 4)
    draw(seconds)
  }
  function rest(): void {
    if (still) return
    still = true
    quality = 0.75
    cancelAnimationFrame(frame)
    lean = [0, 0]
    tired()
    size()
    draw(0)
  }
  function size(): void {
    if (!screen) return
    const ratio = Math.min(Math.min(2, devicePixelRatio || 1) * quality, Math.sqrt(most / (screen.width * screen.height)))
    const [width, height] = [Math.round(screen.width * ratio), Math.round(screen.height * ratio)]
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
  }
  const ends = new AbortController()
  const recolour = () => {
    colours = recoloured()
    if (still) {
      night = isNight() ? 1 : 0
      draw(0)
    }
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolour, { signal: ends.signal })
  window.addEventListener('pointermove', ({ pointerType, clientX, clientY }) => {
    if (pointerType === 'mouse') leaning = [(clientX / innerWidth - 0.5) * 1.1, (0.5 - clientY / innerHeight) * 0.5]
  }, { passive: true, signal: ends.signal })

  return {
    get still() {
      return still
    },
    fit(to) {
      const first = !screen
      screen = to
      if (first) {
        const took = timeOf(gl, () => draw(0))
        slow = !quick || took > 12
        if (slow) {
          still = true
          most = SMALL * 300 / took
        }
      }
      size()
      draw(0)
      if (first && !still) frame = requestAnimationFrame(step)
    },
    draw: () => draw(0, false),
    rest,
    destroy() {
      ends.abort()
      clearTimeout(soon)
      cancelAnimationFrame(next)
      cancelAnimationFrame(frame)
      for (const one of [throwing, showing]) one.destroy()
      gl.deleteTexture(shadow)
      gl.deleteFramebuffer(darkroom)
      for (const one of buffers) gl.deleteBuffer(one)
      for (const { array } of shapes) gl.deleteVertexArray(array)
    },
  }
}
