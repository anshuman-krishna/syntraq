import { sendRedirect } from 'h3'
import type { OauthProblem } from '../../../../../shared/oauth'
import { hasMfa, startChallenge } from '../../../../services/mfa'
import { callbackQuery, finishOauth, linkIdentity, providerParams, refuse, userForIdentity } from '../../../../services/oauth'
import { log } from '../../../../utils/log'
import { defineRoute } from '../../../../utils/route'
import { startSession } from '../../../../utils/session'

export default defineRoute({ access: 'public', params: providerParams, query: callbackQuery }, async ({ event, user, params, query }) => {
  try {
    const { identity, linkTo } = await finishOauth(event, params.provider, query)
    if (linkTo) {
      if (user?.id !== linkTo) refuse('signed-out')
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
    const { statusCode, data, message } = error as { statusCode?: number, data?: { problem?: OauthProblem }, message: string }
    if (!statusCode) log.error('oauth callback failed', { reason: message })
    // the login page sends anyone signed in on to today, and the reason would go with it
    return sendRedirect(event, `${user ? '/settings/account' : '/login'}?error=${data?.problem ?? 'unknown'}`)
  }
})
