import { registerBody } from '../../../shared/schemas'
import { register } from '../../services/accounts'
import { clientIp, enforceLimit } from '../../utils/limit'
import { defineRoute } from '../../utils/route'
import { startSession } from '../../utils/session'

export default defineRoute({ access: 'public', body: registerBody }, async ({ event, body }) => {
  enforceLimit(event, 'register', clientIp(event))
  const user = await register(body)
  startSession(event, user.id)
  return { ok: true }
})
