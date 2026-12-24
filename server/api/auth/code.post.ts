import { mfaCodeBody } from '../../../shared/schemas'
import { answerChallenge } from '../../services/mfa'
import { clientIp, enforceLimit } from '../../utils/limit'
import { defineRoute } from '../../utils/route'
import { startSession } from '../../utils/session'

export default defineRoute({ access: 'public', body: mfaCodeBody }, ({ event, body }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  startSession(event, answerChallenge(event, body.code))
  return { ok: true }
})
