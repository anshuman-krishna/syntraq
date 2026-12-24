import { idParams, resolveBody } from '../../../../shared/schemas'
import { resolveApproval } from '../../../services/approvals'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'approvals:resolve', params: idParams, body: resolveBody }, ({ user, params, body }) => {
  resolveApproval(user, params.id, body.status)
  return { ok: true }
})
