import { webhookBody } from '../../../shared/schemas'
import { createWebhook } from '../../services/webhooks'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage', body: webhookBody, notInDemo: true }, ({ user, body }) => createWebhook(user, body))
