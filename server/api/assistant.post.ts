import { assistantBody } from '../../shared/schemas'
import { ask } from '../services/assistant'
import { enforceLimit } from '../utils/limit'
import { defineRoute } from '../utils/route'

export default defineRoute({ access: 'user', body: assistantBody, notInDemo: true }, ({ event, user, body }) => {
  enforceLimit(event, 'assistant', user.companyId)
  return ask(user, body.messages)
})
