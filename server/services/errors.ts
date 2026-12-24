import { log } from '../utils/log'

export interface ErrorReport {
  message: string
  stack?: string | undefined
  path?: string | undefined
  requestId?: string | undefined
}

// always logged. ERROR_WEBHOOK_URL is the operator's own setting, so unlike tenant
// webhooks it may point inside the network.
export function captureError(source: 'server' | 'client', report: ErrorReport) {
  const { message, ...rest } = report
  log.error(message, { source, ...rest })
  const sink = process.env.ERROR_WEBHOOK_URL
  if (!sink) return Promise.resolve()
  return fetch(sink, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source, ...report }),
    signal: AbortSignal.timeout(3000),
  }).then(() => undefined, (error: Error) => log.warn('error report not delivered', { reason: error.message }))
}
