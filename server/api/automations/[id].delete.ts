import { idParams } from '../../../shared/schemas'
import { removeAutomation } from '../../services/automations'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams }, ({ user, params }) => {
  removeAutomation(user, params.id)
  return { ok: true }
})
