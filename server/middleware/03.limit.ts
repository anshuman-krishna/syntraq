import { defineEventHandler } from 'h3'
import { clientIp, enforceLimit } from '../utils/limit'

// before anything is looked up. defineRoute() counts again once it knows who is asking
export default defineEventHandler((event) => {
  if (event.path.startsWith('/api/')) enforceLimit(event, 'address', clientIp(event))
})
