import { listTemplates } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => listTemplates(user.companyId))
