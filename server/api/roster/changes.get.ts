import { rosterQuery } from '../../../shared/schemas'
import { rosterChanges } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', query: rosterQuery }, ({ user, query }) => rosterChanges(user.companyId, query.from, query.to))
