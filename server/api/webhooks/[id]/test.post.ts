import { idParams } from '../../../../shared/schemas'
import { testWebhook } from '../../../services/webhooks'
import { enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams, notInDemo: true }, ({ event, user, params }) => {
  enforceLimit(event, 'outbound', user.companyId)
  return testWebhook(user.companyId, params.id)
})
