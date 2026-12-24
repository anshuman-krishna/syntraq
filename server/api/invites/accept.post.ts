import { acceptInviteBody } from '../../../shared/schemas'
import { acceptInvite } from '../../services/team'
import { clientIp, enforceLimit } from '../../utils/limit'
import { defineRoute } from '../../utils/route'
import { startSession } from '../../utils/session'

export default defineRoute({ access: 'public', body: acceptInviteBody }, async ({ event, body }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  const user = await acceptInvite(body.token, body.name, body.password)
  startSession(event, user.id)
  return { ok: true }
})
