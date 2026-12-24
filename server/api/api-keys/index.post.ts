import { apiKeyBody } from '../../../shared/schemas'
import { createKey } from '../../services/apiKeys'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage', body: apiKeyBody, notInDemo: true }, ({ user, body }) => createKey(user, body.name, body.scopes))
