import { removeResponseHeader } from 'h3'

export default defineNitroPlugin((nitro) => {
  // stamps the request's nonce on the tags nuxt adds around the page. the rendered page
  // itself (html.body) is left alone so nothing in it can pick up a nonce.
  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = event.context.nonce
    if (!nonce) return
    for (const part of ['head', 'bodyPrepend', 'bodyAppend'] as const) {
      html[part] = html[part].map(chunk => chunk.replace(/<(script|style|link)(?=[\s>])/g, `<$1 nonce="${nonce}"`))
    }
  })
  // for a live stream this only runs once the tab has gone, long after its headers
  nitro.hooks.hook('beforeResponse', (event) => {
    if (!event.node.res.headersSent) removeResponseHeader(event, 'x-powered-by')
  })
})
