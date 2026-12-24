import { idParams } from '../../../../../shared/schemas'
import { removeLink } from '../../../../services/oauth'
import { defineRoute } from '../../../../utils/route'

export default defineRoute({ access: 'user', params: idParams }, ({ user, params }) => {
  removeLink(user.id, params.id)
  return { ok: true }
})
