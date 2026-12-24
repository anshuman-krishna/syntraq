import { tokenBody } from '../../../shared/schemas'
import { findInvite } from '../../services/team'
import { clientIp, enforceLimit } from '../../utils/limit'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'public', body: tokenBody }, ({ event, body }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  const { invite, companyName } = findInvite(body.token)
  return { email: invite.email, companyName }
})
