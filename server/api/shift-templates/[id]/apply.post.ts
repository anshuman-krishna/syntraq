import { applyTemplateBody, idParams } from '../../../../shared/schemas'
import { applyTemplate } from '../../../services/roster'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'roster:edit', params: idParams, body: applyTemplateBody }, ({ user, params, body }) => applyTemplate(user, params.id, body.weekStart))
