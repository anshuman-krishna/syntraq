import { randomBytes, randomUUID } from 'node:crypto'
import { defineEventHandler, setResponseHeaders } from 'h3'
import { env } from '../utils/env'

export default defineEventHandler((event) => {
  const nonce = randomBytes(16).toString('base64')
  event.context.nonce = nonce
  event.context.requestId = randomUUID()

  // vite injects styles and talks over a websocket in development
  const dev = import.meta.dev
  setResponseHeaders(event, {
    'X-Request-Id': event.context.requestId,
    'Content-Security-Policy': [
      'default-src \'self\'',
      `script-src 'self' 'nonce-${nonce}'`,
      // vue writes style attributes; <style> elements still need the nonce
      dev ? 'style-src \'self\' \'unsafe-inline\'' : `style-src 'self' 'nonce-${nonce}'`,
      'style-src-attr \'unsafe-inline\'',
      'img-src \'self\' data:',
      `connect-src 'self'${dev ? ' ws:' : ''}`,
      'object-src \'none\'',
      'base-uri \'none\'',
      'form-action \'self\'',
      'frame-ancestors \'none\'',
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    ...(env.https ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
    // pages too. a browser that kept one would show it again on "back" after signing out
    'Cache-Control': 'no-store',
  })
})
