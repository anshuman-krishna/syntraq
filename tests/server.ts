import { readdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { createApp, createRouter, toNodeListener, type EventHandler } from 'h3'
import { eq } from 'drizzle-orm'
import type { UserRole } from '../shared/access'
import { db } from '../server/db/client'
import { users } from '../server/db/schema'
import { hashPassword } from '../server/services/passwords'
import { newId } from '../server/utils/crypto'
import type { Access, RouteHandler } from '../server/utils/route'

// runs the real route files and middleware behind a real port, routed the way nitro
// routes them by file name

export interface RouteFile {
  file: string
  method: string
  path: string
  access: Access
  handler: RouteHandler
}

const API = resolve('server/api')

function filesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)])
}

export async function loadRoutes(): Promise<RouteFile[]> {
  return Promise.all(filesIn(API).sort().map(async (full) => {
    const file = full.slice(API.length + 1)
    const [, name, method] = /^(.*)\.(get|post|put|patch|delete)\.ts$/.exec(file) ?? []
    if (!name || !method) throw new Error(`${file} doesn't say which method it answers`)
    const handler = (await import(full) as { default: RouteHandler }).default
    const path = `/api/${name.replace(/(^|\/)index$/, '').replace(/\[(\w+)\]/g, ':$1')}`.replace(/\/$/, '')
    return { file, method: method.toUpperCase(), path, access: handler.access, handler }
  }))
}

export async function startServer(): Promise<{ url: string, routes: RouteFile[], stop: () => Promise<void> }> {
  const routes = await loadRoutes()
  const app = createApp({
    onError(error, event) {
      const hidden = error.unhandled || error.fatal
      event.node.res.statusCode = error.statusCode
      event.node.res.setHeader('content-type', 'application/json')
      event.node.res.end(JSON.stringify({ statusCode: error.statusCode, message: hidden ? `unhandled: ${error.message}` : error.message, data: error.data }))
    },
  })
  for (const file of filesIn(resolve('server/middleware')).sort()) {
    app.use((await import(file) as { default: EventHandler }).default)
  }
  const router = createRouter()
  for (const route of routes) router.add(route.path, route.handler, route.method.toLowerCase() as 'get')
  app.use(router)

  const server: Server = createServer(toNodeListener(app))
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    routes,
    stop: () => new Promise((done) => {
      server.closeAllConnections()
      server.close(() => done())
    }),
  }
}

export interface Reply<T = Record<string, unknown>> {
  status: number
  headers: Headers
  text: string
  body: T
}

// a browser as far as the server can tell: keeps cookies and sends an origin
export class Client {
  readonly cookies = new Map<string, string>()
  constructor(private url: string, private headers: Record<string, string> = {}) {}

  async send<T = Record<string, unknown>>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply<T>> {
    const response = await fetch(this.url + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(method === 'GET' ? {} : { 'origin': this.url, 'content-type': 'application/json' }),
        ...(this.cookies.size > 0 ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        ...this.headers,
        ...headers,
      },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    })
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!
      if (value === '' || /max-age=0/i.test(cookie)) this.cookies.delete(name!)
      else this.cookies.set(name!, value!)
    }
    const text = await response.text()
    let parsed: unknown = null
    try {
      parsed = JSON.parse(text)
    } catch { /* csv and redirects aren't json */ }
    return { status: response.status, headers: response.headers, text, body: parsed as T }
  }

  get = <T = Record<string, unknown>>(path: string, headers?: Record<string, string>) => this.send<T>('GET', path, undefined, headers)
  post = <T = Record<string, unknown>>(path: string, body: unknown = {}, headers?: Record<string, string>) => this.send<T>('POST', path, body, headers)
  put = <T = Record<string, unknown>>(path: string, body: unknown = {}) => this.send<T>('PUT', path, body)
  patch = <T = Record<string, unknown>>(path: string, body: unknown = {}) => this.send<T>('PATCH', path, body)
  delete = <T = Record<string, unknown>>(path: string, body?: unknown) => this.send<T>('DELETE', path, body)
}

export const PASSWORD = 'correct horse battery'

export async function newCompany(url: string, companyName: string) {
  const admin = new Client(url)
  const email = `${newId()}@example.com`
  const reply = await admin.post('/api/auth/register', { email, password: PASSWORD, name: `${companyName} admin`, companyName })
  if (reply.status !== 200) throw new Error(`register failed: ${reply.text}`)
  const user = db.select().from(users).where(eq(users.email, email)).get()!
  return { admin, email, userId: user.id, companyId: user.companyId }
}

export async function newMember(url: string, companyId: string, role: UserRole, email = `${newId()}@example.com`) {
  const id = newId()
  db.insert(users).values({ id, email, name: `${role} person`, role, companyId, passwordHash: await hashPassword(PASSWORD) }).run()
  const client = new Client(url)
  const reply = await client.post('/api/auth/login', { email, password: PASSWORD })
  if (reply.status !== 200) throw new Error(`login failed: ${reply.text}`)
  return { client, id, email }
}

export const crewInput = (name: string, extra: Record<string, unknown> = {}) =>
  ({ name, role: 'driver', email: `${newId()}@example.com`, phone: '555-0100', hireDate: '2024-01-01', ...extra })
export const vehicleInput = (name: string, extra: Record<string, unknown> = {}) => ({ name, plate: 'ABC 123', type: 'truck', ...extra })

export async function idOf(reply: Promise<Reply<{ id: string }>>): Promise<string> {
  const { status, body, text } = await reply
  if (status !== 200) throw new Error(`expected an id, got ${status}: ${text}`)
  return body.id
}
