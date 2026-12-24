import { loginBody } from '../../../shared/schemas'
import { checkLogin } from '../../services/accounts'
import { hasMfa, startChallenge } from '../../services/mfa'
import { clearLimit, clientIp, enforceLimit } from '../../utils/limit'
import { defineRoute } from '../../utils/route'
import { startSession } from '../../utils/session'

export default defineRoute({ access: 'public', body: loginBody }, async ({ event, body }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  // per account as well, so guessing from many addresses doesn't help
  enforceLimit(event, 'account', body.email)
  const user = await checkLogin(body.email, body.password)
  clearLimit('account', body.email)
  if (hasMfa(user.id)) {
    startChallenge(event, user.id)
    return { code: true }
  }
  startSession(event, user.id)
  return { code: false }
})
