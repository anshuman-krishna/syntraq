import { idParams } from '../../../shared/schemas'
import { removeChecklist } from '../../services/checklists'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'checklists:edit', params: idParams }, ({ user, params }) => {
  removeChecklist(user, params.id)
  return { ok: true }
})
