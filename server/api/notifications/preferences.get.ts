import { getPreferences } from '../../services/notifications'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => getPreferences(user.id))
