import { idParams } from '../../../../shared/schemas'
import { removeInvite } from '../../../services/team'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'team:manage', params: idParams }, ({ user, params }) => {
  removeInvite(user, params.id)
  return { ok: true }
})
