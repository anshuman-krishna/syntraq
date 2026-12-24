import { automationBody, idParams } from '../../../shared/schemas'
import { saveAutomation } from '../../services/automations'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams, body: automationBody }, ({ user, params, body }) => saveAutomation(user, body, params.id))
