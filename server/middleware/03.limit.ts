import { defineEventHandler } from 'h3'
import { clientIp, enforceLimit } from '../utils/limit'

export default defineEventHandler((event) => {
  if (event.path.startsWith('/api/')) enforceLimit(event, 'request', clientIp(event))
})
