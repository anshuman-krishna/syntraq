// stamps the request's nonce on the tags nuxt adds around the page. the rendered page
// itself (html.body) is left alone so nothing in it can pick up a nonce.
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = event.context.nonce
    if (!nonce) return
    for (const part of ['head', 'bodyPrepend', 'bodyAppend'] as const) {
      html[part] = html[part].map(chunk => chunk.replace(/<(script|style|link)(?=[\s>])/g, `<$1 nonce="${nonce}"`))
    }
  })
})
