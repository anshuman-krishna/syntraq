import { idParams, webhookBody } from '../../../../shared/schemas'
import { updateWebhook } from '../../../services/webhooks'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams, body: webhookBody, notInDemo: true }, ({ user, params, body }) => {
  updateWebhook(user, params.id, body)
  return { ok: true }
})
