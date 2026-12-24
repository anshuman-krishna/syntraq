import { proofBody } from '../../../../../shared/schemas'
import { reauthenticate } from '../../../../services/accounts'
import { beginOauth, providerParams } from '../../../../services/oauth'
import { enforceLimit } from '../../../../utils/limit'
import { defineRoute } from '../../../../utils/route'

// a connected account is another way in, for good. a post, so the browser says where it came from.
export default defineRoute({ access: 'user', params: providerParams, body: proofBody, notInDemo: true }, async ({ event, user, params, body }) => {
  enforceLimit(event, 'account', `password:${user.id}`)
  await reauthenticate(user, body)
  return { url: beginOauth(event, params.provider, user.id) }
})
