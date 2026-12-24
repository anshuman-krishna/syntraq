import { defineRoute } from '../../../utils/route'
import { listSessions } from '../../../utils/session'

export default defineRoute({ access: 'user' }, ({ user }) => listSessions(user))
