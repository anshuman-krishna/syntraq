import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { sign } from '../server/services/webhooks'

// people copy this into their own servers, so it has to keep working
it('the signature check in the readme tells our webhooks from anything else', async () => {
  const snippet = /```js\n([\s\S]+?)```/.exec(readFileSync('README.md', 'utf8'))![1]!
  const { isFromSyntraq } = await import(`data:text/javascript,${encodeURIComponent(snippet)}`) as
    { isFromSyntraq: (secret: string, signature: string, rawBody: string) => boolean }
  const now = Math.floor(Date.now() / 1000)
  const body = '{"id":"0f3c","event":"shift.updated"}'
  const signature = sign('whsec_ours', now, body)
  expect(isFromSyntraq('whsec_ours', signature, body)).toBe(true)
  expect(isFromSyntraq('whsec_other', signature, body)).toBe(false)
  expect(isFromSyntraq('whsec_ours', signature, body.replace('updated', 'created'))).toBe(false)
  expect(isFromSyntraq('whsec_ours', sign('whsec_ours', now - 600, body), body)).toBe(false)
  for (const junk of ['', 'v1=', `t=${now}`, `t=${now},v1=zz`, 'nonsense']) expect(isFromSyntraq('whsec_ours', junk, body)).toBe(false)
})
