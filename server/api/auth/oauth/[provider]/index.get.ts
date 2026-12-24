import { sendRedirect } from 'h3'
import { z } from 'zod'
import { PROVIDERS, beginOauth } from '../../../../services/oauth'
import { clientIp, enforceLimit } from '../../../../utils/limit'
import { defineRoute } from '../../../../utils/route'

const providerParams = z.object({ provider: z.enum(PROVIDERS) })

export default defineRoute({ access: 'public', params: providerParams, query: z.object({ link: z.string().optional() }) }, ({ event, user, params, query }) => {
  enforceLimit(event, 'signIn', clientIp(event))
  return sendRedirect(event, beginOauth(event, params.provider, query.link && user ? user.id : null))
})
