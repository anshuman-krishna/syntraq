import { idParams } from '../../../../shared/schemas'
import { removeTemplate } from '../../../services/roster'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'roster:edit', params: idParams }, ({ user, params }) => {
  removeTemplate(user.companyId, params.id)
  return { ok: true }
})
