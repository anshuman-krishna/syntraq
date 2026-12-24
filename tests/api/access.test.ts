import { request } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { can, type Permission, type UserRole } from '../../shared/access'
import { resetLimits } from '../../server/utils/limit'
import { Client, newCompany, newMember, startServer, type RouteFile } from '../server'

// driven by the route files themselves, so a new route is covered the day it's added

let server: Awaited<ReturnType<typeof startServer>>
let company: Awaited<ReturnType<typeof newCompany>>
beforeAll(async () => {
  server = await startServer()
  company = await newCompany(server.url, 'Acme')
})
afterAll(() => server.stop())
beforeEach(resetLimits)

const PUBLIC = [
  'auth/code.post.ts', 'auth/login.post.ts', 'auth/logout.post.ts', 'auth/me.get.ts', 'auth/oauth/[provider]/callback.get.ts',
  'auth/oauth/[provider]/index.get.ts', 'auth/password-reset/confirm.post.ts', 'auth/password-reset/request.post.ts', 'auth/register.post.ts',
  'billing/webhook.post.ts', 'client-error.post.ts', 'demo.post.ts', 'health.get.ts', 'invites/accept.post.ts', 'invites/lookup.post.ts',
]
const url = (route: RouteFile) => route.path.replace(/:(\w+)/g, 'x1')
const needsPermission = (route: RouteFile): route is RouteFile & { access: Permission } =>
  typeof route.access === 'string' && !['public', 'user'].includes(route.access)

describe('who can call what', () => {
  it('has a declared access rule on every route', () => {
    expect(server.routes.filter(route => !route.access).map(route => route.file)).toEqual([])
    expect(server.routes.length).toBeGreaterThan(90)
  })

  it('leaves exactly these routes open to anyone', () => {
    expect(server.routes.filter(route => route.access === 'public').map(route => route.file).sort()).toEqual([...PUBLIC].sort())
  })

  it('turns away anyone who isn\'t signed in', async () => {
    const stranger = new Client(server.url)
    for (const route of server.routes.filter(route => route.access !== 'public')) {
      resetLimits()
      expect([route.file, (await stranger.send(route.method, url(route), route.method === 'GET' ? undefined : {})).status]).toEqual([route.file, 401])
    }
  })

  it.each(['operator', 'manager'] as UserRole[])('holds a %s to their role on every restricted route', async (role) => {
    const { client } = await newMember(server.url, company.companyId, role)
    const refused: string[] = []
    for (const route of server.routes.filter(needsPermission)) {
      resetLimits()
      const { status } = await client.send(route.method, url(route), route.method === 'GET' ? undefined : {})
      if (status === 403) refused.push(route.file)
    }
    expect(refused).toEqual(server.routes.filter(needsPermission).filter(route => !can(role, route.access)).map(route => route.file))
    expect(refused.length).toBeGreaterThan(role === 'operator' ? 40 : 15)
  })

  // only the headers are ever sent, so a route that waited for the body would hang here
  it('settles the size of a body before reading it, on every route that could get one', async () => {
    const ask = (route: RouteFile, headers: Record<string, string>) => new Promise<number>((resolve, reject) => {
      const sent = request(server.url + url(route), { method: route.method, headers: { origin: server.url, ...headers } }, (reply) => {
        resolve(reply.statusCode!)
        sent.destroy()
      })
      sent.on('error', reject)
      sent.flushHeaders()
    })
    for (const route of server.routes.filter(route => route.method !== 'GET')) {
      resetLimits()
      expect([route.file, await ask(route, { 'content-length': '2000000' }), await ask(route, { 'transfer-encoding': 'chunked' })]).toEqual([route.file, 413, 411])
    }
  })

  it('doesn\'t accept a session where an api key is needed', async () => {
    for (const route of server.routes.filter(route => typeof route.access === 'object')) {
      expect((await company.admin.get(url(route))).status).toBe(401)
    }
  })
})
