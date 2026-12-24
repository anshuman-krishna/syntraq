import { listAudit } from '../services/audit'
import { defineRoute } from '../utils/route'

export default defineRoute({ access: 'audit:read' }, ({ user }) => listAudit(user.companyId))
