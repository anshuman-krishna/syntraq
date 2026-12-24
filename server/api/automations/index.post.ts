import { automationBody } from '../../../shared/schemas'
import { saveAutomation } from '../../services/automations'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'integrations:manage', body: automationBody }, ({ user, body }) => saveAutomation(user, body))
