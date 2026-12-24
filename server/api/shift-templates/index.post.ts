import { templateBody } from '../../../shared/schemas'
import { createTemplate } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'roster:edit', body: templateBody }, ({ user, body }) => createTemplate(user, body))
