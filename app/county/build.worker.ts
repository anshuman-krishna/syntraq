import { cutLand } from './cut'
import { fir, hauler, hydrovac, put } from './things'

// cutting up the hills takes a moment, and the page has better things to do
const post = postMessage as (message: unknown, transfer: Transferable[]) => void

function build(gap: number) {
  const { mesh, trees, lamps } = put()
  return { land: cutLand(gap), things: mesh, trees, lamps, fir: fir(), trucks: [hydrovac(), hauler()] as const }
}
export type Built = ReturnType<typeof build>

addEventListener('message', ({ data }: MessageEvent<number>) => {
  const built = build(data)
  const meshes = [built.land, built.things, built.fir, ...built.trucks]
  post(built, [...meshes.flatMap(({ points, corners }) => [points, corners.buffer]), built.trees.buffer])
})
