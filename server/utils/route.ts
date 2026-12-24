import type { EventHandler, EventHandlerRequest, H3Event } from 'h3'
import { defineEventHandler, getQuery, getRequestHeader, getRouterParams, readBody } from 'h3'
import type { z, ZodType } from 'zod'
import { can, type Permission } from '../../shared/access'
import type { ApiScope } from '../../shared/events'
import { authenticateApiKey, type ApiCaller } from '../services/apiKeys'
import { fail } from './fail'
import { clientIp, enforceLimit } from './limit'
import { getUser, type SessionUser } from './session'

// who may call a route. 'public' is anyone, 'user' is anyone signed in, a permission
// needs a role that has it, and { scope } is an api key holding that scope.
export type Access = 'public' | 'user' | Permission | { scope: ApiScope }

type Caller<A extends Access> =
  A extends 'public' ? { user: SessionUser | null }
    : A extends { scope: ApiScope } ? { key: ApiCaller }
      : { user: SessionUser }

type Parsed<S> = S extends ZodType ? z.output<S> : undefined

interface Route<A extends Access, B, Q, P> {
  access: A
  body?: B
  query?: Q
  params?: P
  // anything that reaches outside the server is off for throwaway demo companies
  notInDemo?: boolean
  // in bytes, for a route that needs more than the rest
  maxBody?: number
}

const MAX_BODY = 256 * 1024

function parse<S extends ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const issue = result.error.issues[0]!
  const field = issue.path.join('.')
  // zod's own messages describe types; ours are written for people
  const message = issue.message.startsWith('Invalid') || issue.message.startsWith('Too') ? `check ${field || 'the request'}: ${issue.message.toLowerCase()}` : issue.message
  return fail(400, message, { field })
}

// a body is held in memory whole, so its size is settled before any of it is read
function checkBodySize(event: H3Event, max: number) {
  const length = getRequestHeader(event, 'content-length')
  if (length === undefined && getRequestHeader(event, 'transfer-encoding')) fail(411, 'send a content-length')
  if (Number(length) > max) fail(413, 'that request is too large')
}

export type RouteHandler<R = unknown> = EventHandler<EventHandlerRequest, Promise<Awaited<R>>> & { access: Access }

export function defineRoute<
  A extends Access,
  B extends ZodType | undefined = undefined,
  Q extends ZodType | undefined = undefined,
  P extends ZodType | undefined = undefined,
  R = unknown,
>(
  route: Route<A, B, Q, P>,
  handler: (context: { event: H3Event, body: Parsed<B>, query: Parsed<Q>, params: Parsed<P> } & Caller<A>) => R,
): RouteHandler<R> {
  const { access, maxBody = MAX_BODY } = route
  const wrapped = defineEventHandler(async (event): Promise<Awaited<R>> => {
    // on every route, not only those that say they take a body
    checkBodySize(event, maxBody)
    let caller: { user: SessionUser | null } | { key: ApiCaller }
    if (typeof access === 'object') {
      caller = { key: await authenticateApiKey(event, access.scope) }
    } else {
      const user = getUser(event)
      // by the session that was found, not by the cookie: a made-up one would come with an
      // allowance of its own
      if (user) enforceLimit(event, 'person', user.id)
      else enforceLimit(event, 'visitor', clientIp(event))
      if (access !== 'public') {
        if (!user) fail(401, 'sign in first')
        if (access !== 'user' && !can(user.role, access)) fail(403, 'your role can\'t do that')
      }
      if (route.notInDemo && user?.demo) fail(403, 'this is switched off in the demo')
      caller = { user }
    }

    const params = route.params ? parse(route.params, getRouterParams(event, { decode: true })) : undefined
    const query = route.query ? parse(route.query, getQuery(event)) : undefined
    let body: unknown
    if (route.body) {
      const raw: unknown = await readBody(event).catch(() => fail(400, 'the request body isn\'t valid json'))
      body = parse(route.body, raw ?? {})
    }
    return await handler({ event, body, query, params, ...caller } as unknown as Parameters<typeof handler>[0])
  })
  return Object.assign(wrapped, { access })
}
