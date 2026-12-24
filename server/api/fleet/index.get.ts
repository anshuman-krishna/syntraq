import { listFleet } from '../../services/fleet'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => listFleet(user.companyId))
