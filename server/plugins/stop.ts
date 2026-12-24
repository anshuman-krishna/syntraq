import { closeStreams } from '../services/live'

// told to stop, nitro lets open requests finish first. a live stream never does, so it would sit
// out the full 30 seconds while the boards listen to a server that has already been replaced
export default defineNitroPlugin(() => {
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => closeStreams(() => true))
})
