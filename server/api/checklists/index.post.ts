import { checklistBody } from '../../../shared/schemas'
import { saveChecklist } from '../../services/checklists'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'checklists:edit', body: checklistBody }, ({ user, body }) => saveChecklist(user, body))
