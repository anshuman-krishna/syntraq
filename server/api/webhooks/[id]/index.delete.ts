import { idParams } from '../../../../shared/schemas'
import { removeWebhook } from '../../../services/webhooks'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams }, ({ user, params }) => {
  removeWebhook(user, params.id)
  return { ok: true }
})
