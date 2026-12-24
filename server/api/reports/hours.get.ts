import { rosterQuery } from '../../../shared/schemas'
import { hoursReport } from '../../services/reports'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'reports:read', query: rosterQuery }, ({ user, query }) => hoursReport(user.companyId, query.from, query.to))
