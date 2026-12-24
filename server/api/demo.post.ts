import { z } from 'zod'
import { isTimezone } from '../../shared/time'
import { createDemo } from '../services/demo'
import { clientIp, enforceLimit } from '../utils/limit'
import { defineRoute } from '../utils/route'
import { startSession } from '../utils/session'

export default defineRoute({ access: 'public', body: z.object({ timezone: z.string().refine(isTimezone).default('UTC') }) }, ({ event, body }) => {
  enforceLimit(event, 'demo', clientIp(event))
  startSession(event, createDemo(body.timezone).admin.id)
  return { ok: true }
})
