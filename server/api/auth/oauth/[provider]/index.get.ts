import { sendRedirect } from 'h3'
import { providerParams, beginOauth } from '../../../../services/oauth'
import { clientIp, enforceLimit } from '../../../../utils/limit'
import { defineRoute } from '../../../../utils/route'

export default defineRoute({ access: 'public', params: providerParams }, ({ event, params }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  return sendRedirect(event, beginOauth(event, params.provider, null))
})
