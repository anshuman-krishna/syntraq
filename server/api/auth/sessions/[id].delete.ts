import { idParams } from '../../../../shared/schemas'
import { defineRoute } from '../../../utils/route'
import { endSessionById } from '../../../utils/session'

export default defineRoute({ access: 'user', params: idParams }, ({ user, params }) => {
  endSessionById(user.id, params.id)
  return { ok: true }
})
