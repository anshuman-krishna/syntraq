import { passwordBody } from '../../../shared/schemas'
import { changePassword } from '../../services/accounts'
import { enforceLimit } from '../../utils/limit'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: passwordBody, notInDemo: true }, async ({ event, user, body }) => {
  enforceLimit(event, 'account', `password:${user.id}`)
  await changePassword(user, body, body.next)
  return { ok: true }
})
