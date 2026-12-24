import { idParams } from '../../../../shared/schemas'
import { webhookDeliveries } from '../../../services/webhooks'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams }, ({ user, params }) => webhookDeliveries(user.companyId, params.id))
