import { rosterQuery } from '../../../shared/schemas'
import { crewIdsOf, loadRoster } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', query: rosterQuery }, ({ user, query }) => ({
  ...loadRoster(user.companyId, query.from, query.to), me: crewIdsOf(user),
}))
