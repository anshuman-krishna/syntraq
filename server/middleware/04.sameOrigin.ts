import { defineEventHandler, getRequestHeader } from 'h3'
import { env } from '../utils/env'
import { fail } from '../utils/fail'

// stripe signs its calls, and the public api carries a key instead of a cookie
const EXEMPT = ['/api/billing/webhook', '/api/public/']

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host
  } catch {
    return null
  }
}

// cookies travel with requests that other sites cause, so anything that changes state
// has to say it came from here. browsers set both of these headers and pages can't.
export default defineEventHandler((event) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(event.method)) return
  if (!event.path.startsWith('/api/') || EXEMPT.some(path => event.path.startsWith(path))) return

  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin') fail(403, 'that request came from another site')

  const origin = getRequestHeader(event, 'origin')
  const host = origin ? hostOf(origin) : null
  if (host && (host === getRequestHeader(event, 'host') || host === new URL(env.appUrl).host)) return
  if (!origin && site === 'same-origin') return
  fail(403, 'that request came from another site')
})
