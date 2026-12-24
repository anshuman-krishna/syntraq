import { idParams } from '../../../../shared/schemas'
import { revokeKey } from '../../../services/apiKeys'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams }, ({ user, params }) => {
  revokeKey(user, params.id)
  return { ok: true }
})
