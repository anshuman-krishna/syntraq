import { sendRedirect } from 'h3'
import { z } from 'zod'
import { hasMfa, startChallenge } from '../../../../services/mfa'
import { PROVIDERS, finishOauth, linkIdentity, userForIdentity } from '../../../../services/oauth'
import { fail } from '../../../../utils/fail'
import { log } from '../../../../utils/log'
import { defineRoute } from '../../../../utils/route'
import { startSession } from '../../../../utils/session'

const providerParams = z.object({ provider: z.enum(PROVIDERS) })

export default defineRoute({
  access: 'public',
  params: providerParams,
  query: z.object({ code: z.string().max(4000).optional(), state: z.string().max(200).optional() }),
}, async ({ event, user, params, query }) => {
  try {
    const { identity, linkTo } = await finishOauth(event, params.provider, query)
    if (linkTo) {
      if (user?.id !== linkTo) fail(401, 'sign in again before connecting an account')
      linkIdentity(user, params.provider, identity)
      return await sendRedirect(event, '/settings/account')
    }
    const account = userForIdentity(params.provider, identity)
    if (hasMfa(account.id)) {
      startChallenge(event, account.id)
      return await sendRedirect(event, '/login?step=code')
    }
    startSession(event, account.id)
    return await sendRedirect(event, '/today')
  } catch (error) {
    // the person is looking at a browser tab, not an api client
    const { statusCode, message } = error as { statusCode?: number, message: string }
    if (!statusCode) log.error('oauth callback failed', { reason: message })
    return sendRedirect(event, `/login?${new URLSearchParams({ error: statusCode ? message : 'that sign-in didn\'t work. try again' })}`)
  }
})
