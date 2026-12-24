import { listViews } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => listViews(user.id))
