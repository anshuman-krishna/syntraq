import { defineRoute } from '../../../utils/route'
import { endOtherSessions } from '../../../utils/session'

export default defineRoute({ access: 'user' }, ({ user }) => {
  endOtherSessions(user.id, user.sessionId)
  return { ok: true }
})
