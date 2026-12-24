import { resetRequestBody } from '../../../../shared/schemas'
import { requestReset } from '../../../services/accounts'
import { clientIp, enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'public', body: resetRequestBody }, ({ event, body }) => {
  enforceLimit(event, 'email', clientIp(event))
  enforceLimit(event, 'email', body.email)
  requestReset(body.email)
  return { ok: true }
})
