import { profileBody } from '../../../shared/schemas'
import { renameUser } from '../../services/accounts'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: profileBody }, ({ user, body }) => {
  renameUser(user.id, body.name)
  return { ok: true }
})
