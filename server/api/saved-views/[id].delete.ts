import { idParams } from '../../../shared/schemas'
import { removeView } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', params: idParams }, ({ user, params }) => {
  removeView(user.id, params.id)
  return { ok: true }
})
