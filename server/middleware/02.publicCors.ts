import { appendResponseHeader, defineEventHandler, getRequestHeader, sendNoContent, setResponseHeaders } from 'h3'

// only the api-key api answers other origins, and only the ones listed
export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/public/')) return
  appendResponseHeader(event, 'Vary', 'Origin')

  const allowed = (process.env.PUBLIC_API_CORS_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean)
  const origin = getRequestHeader(event, 'origin')
  if (origin && allowed.includes(origin)) {
    setResponseHeaders(event, {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Max-Age': 86400,
    })
  }
  if (event.method === 'OPTIONS') return sendNoContent(event)
})
