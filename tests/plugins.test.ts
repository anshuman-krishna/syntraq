import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { resolve } from 'node:path'
import { createEvent, type H3Event } from 'h3'
import { expect, it, vi } from 'vitest'

it('takes the framework\'s name off a reply, unless it has already gone out', async () => {
  vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
  const { default: plugin } = await import(resolve('server/plugins/pages.ts')) as { default: (nitro: unknown) => void }
  const hooks = new Map<string, (event: H3Event) => void>()
  plugin({ hooks: { hook: (name: string, run: (event: H3Event) => void) => hooks.set(name, run) } })
  const reply = () => {
    const request = new IncomingMessage(new Socket())
    const response = new ServerResponse(request)
    response.setHeader('x-powered-by', 'Nuxt')
    return { response, event: createEvent(request, response) }
  }

  const page = reply()
  hooks.get('beforeResponse')!(page.event)
  expect(page.response.hasHeader('x-powered-by')).toBe(false)

  const stream = reply()
  stream.response.flushHeaders()
  expect(() => hooks.get('beforeResponse')!(stream.event)).not.toThrow()
})
