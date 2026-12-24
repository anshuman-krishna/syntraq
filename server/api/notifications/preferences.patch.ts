import { preferencesBody } from '../../../shared/schemas'
import { setPreferences } from '../../services/notifications'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: preferencesBody }, ({ user, body }) => setPreferences(user.id, user.companyId, body))
