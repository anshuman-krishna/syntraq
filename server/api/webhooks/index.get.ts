import { listWebhooks } from '../../services/webhooks'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage' }, ({ user }) => listWebhooks(user.companyId))
