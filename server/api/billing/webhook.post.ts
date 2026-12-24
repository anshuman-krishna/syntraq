import { getRequestHeader, readRawBody } from 'h3'
import { handleStripeEvent } from '../../services/billing'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'public', maxBody: 1024 * 1024 }, async ({ event }) => {
  await handleStripeEvent(await readRawBody(event) ?? '', getRequestHeader(event, 'stripe-signature') ?? '')
  return { ok: true }
})
