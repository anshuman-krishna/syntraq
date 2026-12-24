import { resetConfirmBody } from '../../../../shared/schemas'
import { confirmReset } from '../../../services/accounts'
import { clientIp, enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'public', body: resetConfirmBody }, async ({ event, body }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  await confirmReset(body.token, body.password)
  return { ok: true }
})
