import { listNotifications } from '../../services/notifications'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => listNotifications(user.id))
