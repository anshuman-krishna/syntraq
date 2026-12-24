import { mfaCodeBody } from '../../../../shared/schemas'
import { audit } from '../../../services/audit'
import { confirmMfa } from '../../../services/mfa'
import { enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'
import { endOtherSessions } from '../../../utils/session'

export default defineRoute({ access: 'user', body: mfaCodeBody }, ({ event, user, body }) => {
  enforceLimit(event, 'account', `mfa-setup:${user.id}`)
  const recoveryCodes = confirmMfa(user.id, body.code)
  endOtherSessions(user.id, user.sessionId)
  audit(user, 'account.mfa_on', 'user', user.id)
  return { recoveryCodes }
})
