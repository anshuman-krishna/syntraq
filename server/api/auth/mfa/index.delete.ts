import { reauthBody } from '../../../../shared/schemas'
import { reauthenticate } from '../../../services/accounts'
import { audit } from '../../../services/audit'
import { removeMfa } from '../../../services/mfa'
import { enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user', body: reauthBody }, async ({ event, user, body }) => {
  enforceLimit(event, 'account', `password:${user.id}`)
  await reauthenticate(user, body)
  removeMfa(user.id)
  audit(user, 'account.mfa_off', 'user', user.id)
  return { ok: true }
})
