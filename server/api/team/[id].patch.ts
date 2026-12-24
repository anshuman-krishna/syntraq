import { idParams, memberBody } from '../../../shared/schemas'
import { updateMember } from '../../services/team'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'team:manage', params: idParams, body: memberBody }, ({ user, params, body }) => {
  updateMember(user, params.id, body)
  return { ok: true }
})
