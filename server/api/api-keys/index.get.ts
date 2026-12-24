import { apiUsage, listKeys } from '../../services/apiKeys'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage' }, ({ user }) => ({ keys: listKeys(user.companyId), usage: apiUsage(user.companyId) }))
