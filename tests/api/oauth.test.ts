import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '../../server/db/client'
import { oauthAccounts, sessions, users } from '../../server/db/schema'
import { resetLimits } from '../../server/utils/limit'
import { fromBase32, totp } from '../../server/services/mfa'
import { Client, newCompany, PASSWORD, startServer } from '../server'

let server: Awaited<ReturnType<typeof startServer>>
const realFetch = globalThis.fetch
let claims: Record<string, unknown> = {}
let exchanged: URLSearchParams | undefined
let tokenEndpoint: (() => Promise<Response>) | null = null

beforeAll(async () => {
  Object.assign(process.env, {
    OAUTH_GOOGLE_CLIENT_ID: 'google-id', OAUTH_GOOGLE_CLIENT_SECRET: 's', OAUTH_MICROSOFT_CLIENT_ID: 'ms-id', OAUTH_MICROSOFT_CLIENT_SECRET: 's',
  })
  server = await startServer()
  // stands in for the providers' token endpoints; everything else goes through
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
    if (!/googleapis|microsoftonline/.test(input)) return realFetch(input, init)
    if (tokenEndpoint) return tokenEndpoint()
    exchanged = init!.body as URLSearchParams
    const token = `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`
    return Promise.resolve(Response.json({ id_token: token }))
  })
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await server.stop()
})
beforeEach(() => {
  resetLimits()
  tokenEndpoint = null
})

type Provider = 'google' | 'microsoft'
interface Tamper { state?: string, nonce?: string, answer?: string }

async function signIn(client: Client, provider: Provider, identity: Record<string, unknown>, tamper: Tamper = {}) {
  const start = await client.get(`/api/auth/oauth/${provider}`)
  return comeBack(client, provider, start.headers.get('location')!, identity, tamper)
}

async function connect(client: Client, provider: Provider, identity: Record<string, unknown>, proof: Record<string, unknown> = { password: PASSWORD }) {
  const start = await client.post<{ url: string }>(`/api/auth/oauth/${provider}/link`, proof)
  if (start.status !== 200) throw new Error(`refused with ${start.status}`)
  return comeBack(client, provider, start.body.url, identity)
}

async function comeBack(client: Client, provider: Provider, location: string, identity: Record<string, unknown>, tamper: Tamper = {}) {
  const url = new URL(location)
  claims = {
    aud: `${provider === 'google' ? 'google' : 'ms'}-id`, exp: Date.now() / 1000 + 60, nonce: tamper.nonce ?? url.searchParams.get('nonce'), ...identity,
  }
  const reply = await client.get(`/api/auth/oauth/${provider}/callback?${tamper.answer ?? 'code=c'}&state=${tamper.state ?? url.searchParams.get('state')}`)
  return { url, location: reply.headers.get('location')! }
}
const signedIn = async (client: Client) => (await client.get<{ user: { email: string } | null }>('/api/auth/me')).body.user?.email ?? null

describe('signing in with a provider', () => {
  it('sends state, nonce and a pkce challenge, and proves the verifier', async () => {
    const client = new Client(server.url)
    const { url, location } = await signIn(client, 'google', { sub: 'g1', email: 'new@example.com', email_verified: true, name: 'New Person' })
    for (const param of ['state', 'nonce', 'code_challenge']) expect(url.searchParams.get(param)!.length).toBeGreaterThan(40)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(exchanged!.get('code_verifier')!.length).toBeGreaterThan(40)
    expect(location).toBe('/today')
    expect(await signedIn(client)).toBe('new@example.com')
  })

  it.each([
    ['a different state', 'expired', { state: 'x'.repeat(43) }, {}],
    ['a different nonce', 'unchecked', { nonce: 'x'.repeat(43) }, {}],
    ['a token for another app', 'unchecked', {}, { aud: 'someone-else' }],
    ['an expired token', 'unchecked', {}, { exp: 1 }],
    ['an unconfirmed google address', 'no-address', {}, { email_verified: false }],
    ['someone who pressed cancel', 'cancelled', { answer: 'error=access_denied' }, {}],
    ['any other error, without repeating it', 'refused', { answer: 'error=server_error&error_description=call+555+0100' }, {}],
  ])('refuses %s', async (_name, problem, tamper, extra) => {
    const client = new Client(server.url)
    const { location } = await signIn(client, 'google', { sub: 'g-bad', email: 'bad@example.com', email_verified: true, ...extra }, tamper)
    expect(location).toBe(`/login?error=${problem}`)
    expect(await signedIn(client)).toBeNull()
  })

  it.each([
    ['refuses the code', 'refused', () => Promise.resolve(new Response('no', { status: 400 }))],
    ['can\'t be reached', 'unknown', () => Promise.reject(new Error('getaddrinfo ENOTFOUND oauth2.googleapis.com'))],
  ])('says so when the provider %s', async (_name, problem, reply) => {
    tokenEndpoint = reply
    const { location } = await signIn(new Client(server.url), 'google', { sub: 'g-down', email: 'down@example.com', email_verified: true })
    expect(location).toBe(`/login?error=${problem}`)
  })

  it('doesn\'t let in someone who has been switched off', async () => {
    const who = { sub: 'g-off', email: 'off@example.com', email_verified: true }
    await signIn(new Client(server.url), 'google', who)
    db.update(users).set({ disabledAt: new Date() }).where(eq(users.email, who.email)).run()
    const client = new Client(server.url)
    expect((await signIn(client, 'google', who)).location).toBe('/login?error=switched-off')
    expect(await signedIn(client)).toBeNull()
  })

  it('never signs in to an existing account on the strength of an email address', async () => {
    const { email, userId } = await newCompany(server.url, 'Victim')
    for (const provider of ['google', 'microsoft'] as const) {
      const attacker = new Client(server.url)
      const { location } = await signIn(attacker, provider, { sub: `evil-${provider}`, email, email_verified: true })
      // the whole address: it goes into browser history and proxy logs, so nobody's email belongs in it
      expect(location).toBe('/login?error=taken')
      expect(await signedIn(attacker)).toBeNull()
    }
    expect(db.select().from(oauthAccounts).all().filter(row => row.userId === userId)).toEqual([])
  })

  it('connects from settings, then signs in to that same account', async () => {
    const { admin, email } = await newCompany(server.url, 'Acme')
    expect((await connect(admin, 'microsoft', { sub: 'ms-1', email: 'other@example.com' })).location).toBe('/settings/account')
    const fresh = new Client(server.url)
    await signIn(fresh, 'microsoft', { sub: 'ms-1', email: 'other@example.com' })
    expect(await signedIn(fresh)).toBe(email)

  })

  it('tells someone signed in why connecting failed on a page they can see', async () => {
    const { admin } = await newCompany(server.url, 'Acme')
    await connect(admin, 'microsoft', { sub: 'ms-taken' })
    const { admin: another, userId } = await newCompany(server.url, 'Other')
    expect((await connect(another, 'microsoft', { sub: 'ms-taken' })).location).toBe('/settings/account?error=not-yours')

    // the session ended while they were away at the provider
    const start = await another.post<{ url: string }>('/api/auth/oauth/google/link', { password: PASSWORD })
    db.delete(sessions).where(eq(sessions.userId, userId)).run()
    expect((await comeBack(another, 'google', start.body.url, { sub: 'late' })).location).toBe('/login?error=signed-out')
  })

  it('asks for the password before adding another way in', async () => {
    const { admin, userId } = await newCompany(server.url, 'Acme')
    await expect(connect(admin, 'google', { sub: 'borrowed' }, {})).rejects.toThrow('refused with 403')
    await expect(connect(admin, 'google', { sub: 'borrowed' }, { password: 'a guess at it' })).rejects.toThrow('refused with 403')
    expect(db.select().from(oauthAccounts).all().filter(row => row.userId === userId)).toEqual([])
  })

  it('won\'t drop the only way in', async () => {
    const client = new Client(server.url)
    await signIn(client, 'google', { sub: 'g-only', email: 'only@example.com', email_verified: true })
    const { body } = await client.get<{ linked: { id: string }[] }>('/api/auth/oauth')
    expect((await client.delete(`/api/auth/oauth/links/${body.linked[0]!.id}`)).status).toBe(409)
    expect((await client.put('/api/auth/password', { next: 'now there is a password' })).status).toBe(200)
    expect((await client.delete(`/api/auth/oauth/links/${body.linked[0]!.id}`)).status).toBe(200)
    expect(db.select().from(users).all().find(user => user.email === 'only@example.com')!.passwordHash).toBeTruthy()
  })
})

describe('an account with no password', () => {
  async function googleOnly(sub: string) {
    const client = new Client(server.url)
    await signIn(client, 'google', { sub, email: `${sub}@example.com`, email_verified: true })
    const { id: userId } = db.select().from(users).where(eq(users.email, `${sub}@example.com`)).get()!
    const age = (minutes: number) => db.update(sessions).set({ createdAt: new Date(Date.now() - minutes * 60_000) }).where(eq(sessions.userId, userId)).run()
    return { client, userId, age }
  }

  it('can\'t be taken over from a session that was left open', async () => {
    const { client, userId, age } = await googleOnly('left-open')
    age(11)
    expect((await client.get('/api/auth/mfa')).body).toMatchObject({ proof: 'recent' })
    const attempts = [
      await client.put('/api/auth/password', { next: 'mine now, thank you' }),
      await client.post('/api/auth/mfa'),
      await client.post('/api/auth/oauth/microsoft/link'),
    ]
    expect(attempts.map(reply => reply.status)).toEqual([403, 403, 403])
    expect(attempts[0]!.body.message).toContain('sign out and in again')
    expect(db.select().from(users).where(eq(users.id, userId)).get()!.passwordHash).toBeNull()

    age(9)
    expect((await client.put('/api/auth/password', { next: 'a password of my own' })).status).toBe(200)
  })

  it('needs a code instead, once two-step sign-in is on', async () => {
    const { client, age } = await googleOnly('two-step')
    const { body: { secret } } = await client.post<{ secret: string }>('/api/auth/mfa')
    const code = (ahead: number) => totp(fromBase32(secret), Math.floor(Date.now() / 30_000) + ahead)
    expect((await client.post('/api/auth/mfa/confirm', { code: code(0) })).status).toBe(200)
    // a session this young would be enough if there were nothing better to ask for
    age(0)
    expect((await client.put('/api/auth/password', { next: 'a password of my own' })).status).toBe(403)
    expect((await client.put('/api/auth/password', { next: 'a password of my own', code: '000000' })).status).toBe(403)
    expect((await client.put('/api/auth/password', { next: 'a password of my own', code: code(1) })).status).toBe(200)
  })
})
