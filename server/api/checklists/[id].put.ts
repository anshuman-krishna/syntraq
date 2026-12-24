import { checklistBody, idParams } from '../../../shared/schemas'
import { saveChecklist } from '../../services/checklists'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'checklists:edit', params: idParams, body: checklistBody }, ({ user, params, body }) => saveChecklist(user, body, params.id))
