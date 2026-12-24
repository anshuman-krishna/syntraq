import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import { deleteCookie, getCookie, setCookie } from 'h3'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db/client'
import { oauthAccounts, users } from '../db/schema'
import { newId, newToken, sameString } from '../utils/crypto'
import { env } from '../utils/env'
import { fail } from '../utils/fail'
import { log } from '../utils/log'
import type { SessionUser } from '../utils/session'
import { createCompany, findUserByEmail } from './accounts'

export const PROVIDERS = ['google', 'microsoft'] as const
export type Provider = typeof PROVIDERS[number]
export const providerParams = z.object({ provider: z.enum(PROVIDERS) })

function settings(provider: Provider) {
  if (provider === 'google') {
    return {
      authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      clientId: process.env.OAUTH_GOOGLE_CLIENT_ID,
      clientSecret: process.env.OAUTH_GOOGLE_CLIENT_SECRET,
    }
  }
  const base = `https://login.microsoftonline.com/${process.env.OAUTH_MICROSOFT_TENANT || 'common'}/oauth2/v2.0`
  return {
    authorize: `${base}/authorize`,
    token: `${base}/token`,
    clientId: process.env.OAUTH_MICROSOFT_CLIENT_ID,
    clientSecret: process.env.OAUTH_MICROSOFT_CLIENT_SECRET,
  }
}

export function configuredProviders(): Provider[] {
  return PROVIDERS.filter((provider) => {
    const { clientId, clientSecret } = settings(provider)
    return Boolean(clientId && clientSecret)
  })
}

function credentials(provider: Provider) {
  const { clientId, clientSecret, ...urls } = settings(provider)
  if (!clientId || !clientSecret) fail(404, 'that sign-in method isn\'t set up here')
  return { clientId, clientSecret, ...urls }
}

const COOKIE = 'syntraq_oauth'
const COOKIE_PATH = '/api/auth/oauth'
const flow = z.object({ provider: z.string(), state: z.string(), nonce: z.string(), verifier: z.string(), linkTo: z.string().nullable() })

function parseJson(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? '')
  } catch {
    return null
  }
}

const redirectUri = (provider: Provider) => `${env.appUrl}/api/auth/oauth/${provider}/callback`

export function beginOauth(event: H3Event, provider: Provider, linkTo: string | null): string {
  const { authorize, clientId } = credentials(provider)
  const pending = { provider, state: newToken(), nonce: newToken(), verifier: newToken(), linkTo }
  setCookie(event, COOKIE, JSON.stringify(pending), { httpOnly: true, secure: env.https, sameSite: 'lax', path: COOKIE_PATH, maxAge: 600 })
  return `${authorize}?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(provider),
    response_type: 'code',
    scope: 'openid email profile',
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })}`
}

const claims = z.object({
  sub: z.string().min(1),
  aud: z.string(),
  nonce: z.string(),
  exp: z.number(),
  email: z.string().optional(),
  email_verified: z.boolean().optional(),
  name: z.string().optional(),
})
export type Identity = z.infer<typeof claims>

export async function finishOauth(event: H3Event, provider: Provider, query: { code?: string | undefined, state?: string | undefined }) {
  const { token, clientId, clientSecret } = credentials(provider)
  const stored = getCookie(event, COOKIE)
  deleteCookie(event, COOKIE, { path: COOKIE_PATH })
  const pending = flow.safeParse(parseJson(stored))
  if (!pending.success || pending.data.provider !== provider || !query.code || !query.state || !sameString(pending.data.state, query.state)) {
    fail(400, 'that sign-in expired. try again')
  }

  const response = await fetch(token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: query.code,
      redirect_uri: redirectUri(provider),
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: pending.data.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    log.warn('oauth token exchange refused', { provider, status: response.status })
    fail(502, `${provider} didn't accept that sign-in. try again`)
  }

  // the token came straight from the provider over tls, so openid connect lets the
  // signature check go. the audience and nonce still have to be ours.
  const { id_token: idToken } = await response.json() as { id_token?: string }
  const payload = idToken?.split('.')[1] ?? ''
  const identity = claims.safeParse(parseJson(Buffer.from(payload, 'base64url').toString('utf8')))
  if (!identity.success || identity.data.aud !== clientId || identity.data.exp * 1000 < Date.now()
    || !sameString(identity.data.nonce, pending.data.nonce)) {
    fail(400, 'that sign-in couldn\'t be checked. try again')
  }
  return { identity: identity.data, linkTo: pending.data.linkTo }
}

// an email address alone never signs anyone in to an existing account. microsoft lets a
// tenant admin put any address on a user, and an address can be registered here by
// someone who doesn't own it. existing accounts connect a provider from settings.
export function userForIdentity(provider: Provider, identity: Identity) {
  const linked = db.select({ user: users }).from(oauthAccounts)
    .innerJoin(users, eq(users.id, oauthAccounts.userId))
    .where(and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerAccountId, identity.sub))).get()
  if (linked) {
    if (linked.user.disabledAt) fail(403, 'this account has been switched off')
    return linked.user
  }

  const email = identity.email?.trim().toLowerCase()
  if (!email || (provider === 'google' && !identity.email_verified)) fail(403, `${provider} didn't share a confirmed email address`)
  if (findUserByEmail(email)) {
    fail(409, `there's already an account for ${email}. sign in with its password, then connect ${provider} in settings`)
  }
  const name = identity.name?.trim().slice(0, 100) || email.split('@')[0]!
  const user = createCompany({ name, email, companyName: `${name}'s company`, passwordHash: null })
  insertLink(user.id, provider, identity)
  return user
}

function insertLink(userId: string, provider: Provider, identity: Identity) {
  db.insert(oauthAccounts).values({ id: newId(), userId, provider, providerAccountId: identity.sub, email: identity.email ?? null }).run()
}

export function linkIdentity(user: SessionUser, provider: Provider, identity: Identity) {
  const existing = db.select().from(oauthAccounts)
    .where(and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerAccountId, identity.sub))).get()
  if (existing && existing.userId !== user.id) fail(409, `that ${provider} account belongs to someone else here`)
  if (!existing) insertLink(user.id, provider, identity)
}

export function listLinks(userId: string) {
  return db.select({ id: oauthAccounts.id, provider: oauthAccounts.provider, email: oauthAccounts.email })
    .from(oauthAccounts).where(eq(oauthAccounts.userId, userId)).all()
}

export function removeLink(userId: string, id: string) {
  const links = listLinks(userId)
  if (!links.some(link => link.id === id)) fail(404, 'not connected')
  const hasPassword = db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()?.hash
  if (!hasPassword && links.length === 1) fail(409, 'set a password first, or you couldn\'t sign in again')
  db.delete(oauthAccounts).where(and(eq(oauthAccounts.id, id), eq(oauthAccounts.userId, userId))).run()
}
