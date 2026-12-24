import { defineEventHandler } from 'h3'
import { viewer, type Viewer } from '../services/company'
import { getUser } from '../utils/session'

// hands the signed-in person to the page render, so it doesn't have to call our own
// api over http to find out who is asking
export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) event.context.viewer = viewer(getUser(event))
})

declare module 'h3' {
  interface H3EventContext {
    viewer?: Viewer
  }
}
