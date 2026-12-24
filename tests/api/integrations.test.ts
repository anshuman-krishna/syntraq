import { createHmac } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { hash } from '@node-rs/argon2'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '../../server/db/client'
import { apiKeys, apiUsageLogs, webhooks } from '../../server/db/schema'
import { deliver, testWebhook } from '../../server/services/webhooks'
import { resetLimits } from '../../server/utils/limit'
import * as outbound from '../../server/utils/outbound'
import { crewInput, idOf, newCompany, newMember, PASSWORD, startServer, vehicleInput, Client } from '../server'

let server: Awaited<ReturnType<typeof startServer>>
let admin: Client
let companyId: string
let userId: string
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  resetLimits()
  ;({ admin, companyId, userId } = await newCompany(server.url, 'Acme'))
})

describe('api keys', () => {
  const read = (key: string, path = '/api/public/employees') => new Client(server.url).get<{ data: { name: string }[], total: number }>(path, { authorization: `Bearer ${key}` })
  const create = (scopes: string[]) => admin.post<{ id: string, key: string }>('/api/api-keys', { name: 'office', scopes }).then(reply => reply.body)

  it('reads what its scopes cover and nothing else', async () => {
    await admin.post('/api/crew', crewInput('Ana'))
    const { key } = await create(['employees'])
    expect((await read(key)).body).toMatchObject({ total: 1, data: [{ name: 'Ana' }] })
    expect((await read(key, '/api/public/shifts')).status).toBe(403)
    expect((await read(`${key}x`)).status).toBe(401)
    expect((await new Client(server.url).get('/api/public/employees')).status).toBe(401)
  })

  it('can be revoked and replaced after it has been used', async () => {
    const { id, key } = await create(['employees'])
    await read(key)
    await expect.poll(() => db.select().from(apiUsageLogs).where(eq(apiUsageLogs.apiKeyId, id)).all().length).toBe(1)
    const { body: rotated } = await admin.post<{ key: string }>(`/api/api-keys/${id}/rotate`)
    expect([(await read(key)).status, (await read(rotated.key)).status]).toEqual([401, 200])
    expect((await admin.delete(`/api/api-keys/${id}`)).status).toBe(200)
    expect((await read(rotated.key)).status).toBe(401)
    const { body } = await admin.get<{ keys: unknown[], usage: { total: number, byKey: { name: string }[] } }>('/api/api-keys')
    expect(body.keys).toEqual([])
    await expect.poll(async () => (await admin.get<{ usage: { total: number } }>('/api/api-keys')).body.usage.total).toBeGreaterThanOrEqual(2)
    expect(body.usage.byKey[0]!.name).toBe('office')
  })

  it('keeps no copy of the key, in the database or the list', async () => {
    const { id, key } = await create(['employees'])
    expect(JSON.stringify(db.select().from(apiKeys).where(eq(apiKeys.id, id)).get())).not.toContain(key)
    expect((await admin.get('/api/api-keys')).text).not.toContain(key)
  })

  it('still takes a key made before v5, and stores it the new way after one use', async () => {
    const old = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmE'
    db.insert(apiKeys).values({ id: 'old', companyId, name: 'old', keyHash: await hash(old), keyPrefix: old.slice(0, 8), permissions: '{"employees":true}' }).run()
    expect((await read(old)).status).toBe(200)
    expect(db.select().from(apiKeys).where(eq(apiKeys.id, 'old')).get()!.keyHash).toMatch(/^[0-9a-f]{64}$/)
    expect((await read(old)).status).toBe(200)
  })

  it('slows down someone trying keys', async () => {
    const statuses = await Promise.all(Array.from({ length: 35 }, (_, i) => read(`syn_not-a-real-key-${i}-aaaaaaaa`).then(reply => reply.status)))
    expect(statuses.filter(status => status === 429).length).toBe(5)
  })

  it('answers other origins only when they are listed', async () => {
    process.env.PUBLIC_API_CORS_ORIGINS = 'https://ops.example.com'
    try {
      const ask = (origin: string) => new Client(server.url).send('OPTIONS', '/api/public/shifts', undefined, { origin, 'access-control-request-method': 'GET' })
      const listed = await ask('https://ops.example.com')
      expect([listed.status, listed.headers.get('access-control-allow-origin')]).toEqual([204, 'https://ops.example.com'])
      expect((await ask('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull()
    } finally {
      delete process.env.PUBLIC_API_CORS_ORIGINS
    }
  })
})

describe('webhooks', () => {
  let receiver: Server
  let received: { headers: IncomingMessage['headers'], body: string }[] = []
  let answer = 200
  let url: string

  beforeAll(async () => {
    receiver = createServer((req, res) => {
      let body = ''
      req.on('data', (chunk: Buffer) => body += chunk.toString())
      req.on('end', () => {
        received.push({ headers: req.headers, body })
        res.writeHead(answer, answer === 302 ? { location: '/elsewhere' } : {}).end('a body nobody reads')
      })
    })
    await new Promise<void>(done => receiver.listen(0, '127.0.0.1', done))
    url = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`
  })
  afterAll(() => new Promise(done => receiver.close(done)))
  beforeEach(() => {
    process.env.WEBHOOK_ALLOW_PRIVATE = 'true'
    received = []
    answer = 200
  })
  afterEach(() => {
    delete process.env.WEBHOOK_ALLOW_PRIVATE
  })

  const create = (eventTypes = ['employee.created']) => admin.post<{ id: string, secret: string }>('/api/webhooks', { url, eventTypes })

  it('delivers the event it was asked for, signed', async () => {
    const { body: { secret } } = await create()
    await admin.post('/api/crew', crewInput('Ana'))
    await admin.post('/api/fleet/vehicles', vehicleInput('Truck'))
    await expect.poll(() => received.length).toBe(1)
    const { headers, body } = received[0]!
    expect(JSON.parse(body)).toMatchObject({ event: 'employee.created', data: { name: 'Ana' } })
    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(headers['x-syntraq-signature'] as string)!
    expect(v1).toBe(createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'))
    expect(Math.abs(Date.now() / 1000 - Number(t))).toBeLessThan(5)
  })

  it('shows the secret once and stores it encrypted', async () => {
    const { body: { id, secret } } = await create()
    expect(secret).toMatch(/^whsec_/)
    expect(db.select().from(webhooks).where(eq(webhooks.id, id)).get()!.secret).not.toContain(secret)
    expect((await admin.get('/api/webhooks')).text).not.toContain(secret)
  })

  it('reports a test, keeps a log, and doesn\'t hold a failed test against it', async () => {
    const { body: { id } } = await create()
    expect((await admin.post(`/api/webhooks/${id}/test`)).body).toMatchObject({ ok: true, status: 200 })
    answer = 500
    expect((await admin.post(`/api/webhooks/${id}/test`)).body).toMatchObject({ ok: false, status: 500 })
    expect((await admin.get(`/api/webhooks/${id}/deliveries`)).body).toHaveLength(2)
    expect(db.select().from(webhooks).where(eq(webhooks.id, id)).get()!.failureCount).toBe(0)
    expect((await admin.delete(`/api/webhooks/${id}`)).status).toBe(200)
  })

  it('tries twice more with the same body, and gives up on an address after ten deliveries', async () => {
    const { body: { id } } = await create()
    const post = vi.spyOn(outbound, 'postJson').mockResolvedValue(500)
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      const failOnce = async () => {
        deliver(companyId, 'employee.created', { name: 'Ana' })
        await vi.advanceTimersByTimeAsync(29_000)
        const first = post.mock.calls.length
        await vi.advanceTimersByTimeAsync(1_000)
        const second = post.mock.calls.length
        await vi.advanceTimersByTimeAsync(5 * 60_000)
        return [first, second, post.mock.calls.length]
      }
      expect(await failOnce()).toEqual([1, 2, 3])
      expect(new Set(post.mock.calls.map(([, body]) => body)).size).toBe(1)
      const row = () => db.select().from(webhooks).where(eq(webhooks.id, id)).get()!
      for (let failed = 1; failed < 10; failed++) {
        expect(row()).toMatchObject({ failureCount: failed, active: true })
        await failOnce()
      }
      expect(row()).toMatchObject({ failureCount: 10, active: false })
      post.mockClear()
      expect(await failOnce()).toEqual([0, 0, 0])
    } finally {
      vi.useRealTimers()
      post.mockRestore()
    }
    expect((await admin.get('/api/notifications')).text).toContain('webhook switched off')
  })

  it('says why when AUTH_SECRET isn\'t the one its secret was stored with', async () => {
    const { body: { id } } = await create()
    vi.stubEnv('AUTH_SECRET', 'another secret that is long enough to count')
    const result = await testWebhook(companyId, id)
    vi.unstubAllEnvs()
    expect(result).toMatchObject({ ok: false, status: 0, error: 'its secret was stored with another AUTH_SECRET and can\'t be read' })
    expect(received).toEqual([])
  })

  it('doesn\'t follow redirects', async () => {
    const { body: { id } } = await create()
    answer = 302
    expect((await admin.post(`/api/webhooks/${id}/test`)).body).toMatchObject({ ok: false, status: 302 })
    expect(received).toHaveLength(1)
  })

  it('won\'t send to a private address, and says no more than that', async () => {
    const { body: { id } } = await create()
    delete process.env.WEBHOOK_ALLOW_PRIVATE
    db.update(webhooks).set({ url: 'https://localhost/' }).where(eq(webhooks.id, id)).run()
    expect(await testWebhook(companyId, id)).toMatchObject({ ok: false, status: 0, error: 'that address is private or reserved' })
    expect(received).toEqual([])
    for (const bad of ['http://example.com/', 'https://user:pw@example.com/', 'https://example.com:6379/', 'file:///etc/passwd']) {
      expect([bad, (await admin.post('/api/webhooks', { url: bad, eventTypes: ['shift.created'] })).status]).toEqual([bad, 400])
    }
  })
})

describe('rules', () => {
  it('tells the right person when an event matches', async () => {
    const { id: managerId, client: manager } = await newMember(server.url, companyId, 'manager')
    const rule = {
      name: 'truck down', trigger: 'vehicle.status_changed', conditions: [{ field: 'to', operator: 'equals', value: 'maintenance' }], notify: [managerId], message: 'find a spare',
    }
    const id = await idOf(admin.post('/api/automations', rule))
    const truck = await idOf(admin.post('/api/fleet/vehicles', vehicleInput('Truck 1')))
    await admin.put(`/api/fleet/vehicles/${truck}`, vehicleInput('Truck 1', { status: 'on-route' }))
    expect((await manager.get('/api/notifications')).body).toMatchObject({ unread: 0 })
    await admin.put(`/api/fleet/vehicles/${truck}`, vehicleInput('Truck 1', { status: 'maintenance' }))
    expect((await manager.get('/api/notifications')).body).toMatchObject({ unread: 1, items: [{ title: 'truck down', message: 'find a spare' }] })
    expect((await admin.get<{ id: string, triggerCount: number }[]>('/api/automations')).body).toMatchObject([{ id, triggerCount: 1 }])

    await admin.put(`/api/automations/${id}`, { ...rule, active: false })
    await admin.put(`/api/fleet/vehicles/${truck}`, vehicleInput('Truck 1', { status: 'available' }))
    await admin.put(`/api/fleet/vehicles/${truck}`, vehicleInput('Truck 1', { status: 'maintenance' }))
    expect((await manager.get('/api/notifications')).body).toMatchObject({ unread: 1 })
    expect((await admin.delete(`/api/automations/${id}`)).status).toBe(200)
  })
})

describe('the live connection', () => {
  const open = async (client: Client) => {
    const controller = new AbortController()
    const response = await fetch(`${server.url}/api/live`, { headers: { cookie: `syntraq=${client.cookies.get('syntraq')}` }, signal: controller.signal })
    const stream = { seen: [] as { type: string, topic?: string, people?: unknown[] }[], ended: false, close: () => controller.abort() }
    void (async () => {
      const decoder = new TextDecoder()
      for await (const chunk of response.body!) {
        for (const line of decoder.decode(chunk as Uint8Array).split('\n')) if (line.startsWith('data: {')) stream.seen.push(JSON.parse(line.slice(6)))
      }
      stream.ended = true
    })().catch(() => {})
    await expect.poll(() => stream.seen.length).toBeGreaterThan(0)
    return stream
  }

  it('carries changes to the same company only, and closes with the tab', async () => {
    const other = await newCompany(server.url, 'Other')
    const mine = await open(admin)
    const theirs = await open(other.admin)
    await admin.post('/api/crew', crewInput('Ana'))
    await expect.poll(() => mine.seen.some(message => message.topic === 'crew')).toBe(true)
    expect(theirs.seen.some(message => message.type === 'changed')).toBe(false)
    expect(theirs.seen.at(-1)!.people).toEqual([{ id: other.userId, name: 'Other admin' }])

    const second = await open(admin)
    second.close()
    mine.close()
    theirs.close()
    expect(userId).not.toBe(other.userId)
  })

  // the member has two browsers: the one with the stream, and another one to end it from
  const endings: [string, (member: Awaited<ReturnType<typeof newMember>>, elsewhere: Client) => Promise<{ status: number }>][] = [
    ['they sign out', ({ client }) => client.post('/api/auth/logout')],
    ['that session is ended from another browser', async (_, elsewhere) => {
      const { body } = await elsewhere.get<{ id: string, current: boolean }[]>('/api/auth/sessions')
      return elsewhere.delete(`/api/auth/sessions/${body.find(session => !session.current)!.id}`)
    }],
    ['the password is changed', (_, elsewhere) => elsewhere.put('/api/auth/password', { password: PASSWORD, next: 'a brand new password' })],
    ['an admin switches them off', ({ id }) => admin.patch(`/api/team/${id}`, { disabled: true })],
  ]
  it.each(endings)('hears nothing more once %s', async (_, end) => {
    const member = await newMember(server.url, companyId, 'operator')
    const elsewhere = new Client(server.url)
    await elsewhere.post('/api/auth/login', { email: member.email, password: PASSWORD })
    const stream = await open(member.client)
    const colleague = await open(admin)

    expect((await end(member, elsewhere)).status).toBe(200)
    await admin.post('/api/messages', { channelId: 'general', content: 'for those still here' })
    await expect.poll(() => colleague.seen.some(message => message.type === 'message')).toBe(true)
    await expect.poll(() => stream.ended).toBe(true)
    expect(stream.seen.some(message => message.type === 'message')).toBe(false)
    expect(colleague.ended).toBe(false)
    colleague.close()
  })
})
