import { clientErrorBody } from '../../shared/schemas'
import { captureError } from '../services/errors'
import { clientIp, enforceLimit } from '../utils/limit'
import { defineRoute } from '../utils/route'

export default defineRoute({ access: 'public', body: clientErrorBody }, ({ event, body }) => {
  enforceLimit(event, 'clientError', clientIp(event))
  void captureError('client', { ...body, requestId: event.context.requestId })
  return { ok: true }
})
