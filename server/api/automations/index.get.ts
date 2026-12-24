import { listAutomations } from '../../services/automations'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage' }, ({ user }) => listAutomations(user.companyId))
