import { captureError } from '../services/errors'

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('error', (error, { event }) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    const unhandled = (error as { unhandled?: boolean }).unhandled
    if (status < 500 && !unhandled) return
    captureError('server', {
      message: error.message,
      stack: error.stack,
      path: event?.path?.split('?')[0],
      requestId: event?.context.requestId,
    })
  })
})
