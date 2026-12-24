import { proofBody } from '../../../../shared/schemas'
import { reauthenticate } from '../../../services/accounts'
import { beginMfa } from '../../../services/mfa'
import { enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'

// it ends with whoever is at the keyboard holding the only codes, so ask who that is
export default defineRoute({ access: 'user', body: proofBody, notInDemo: true }, async ({ event, user, body }) => {
  enforceLimit(event, 'account', `password:${user.id}`)
  await reauthenticate(user, body)
  return beginMfa(user.id, user.email)
})
