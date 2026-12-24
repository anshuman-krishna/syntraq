import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../server/db/client'
import { oauthAccounts, users } from '../../server/db/schema'
import { resetLimits } from '../../server/utils/limit'
import { Client, newCompany, startServer } from '../server'

let server: Awaited<ReturnType<typeof startServer>>
const realFetch = globalThis.fetch
let claims: Record<string, unknown> = {}
let exchanged: URLSearchParams | undefined

beforeAll(async () => {
  Object.assign(process.env, {
    OAUTH_GOOGLE_CLIENT_ID: 'google-id', OAUTH_GOOGLE_CLIENT_SECRET: 's', OAUTH_MICROSOFT_CLIENT_ID: 'ms-id', OAUTH_MICROSOFT_CLIENT_SECRET: 's',
  })
  server = await startServer()
  // stands in for the providers' token endpoints; everything else goes through
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
    if (!/googleapis|microsoftonline/.test(input)) return realFetch(input, init)
    exchanged = init!.body as URLSearchParams
    const token = `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`
    return Promise.resolve(Response.json({ id_token: token }))
  })
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await server.stop()
})
beforeEach(resetLimits)

async function signIn(client: Client, provider: 'google' | 'microsoft', identity: Record<string, unknown>, tamper: { state?: string, nonce?: string, start?: string } = {}) {
  const start = await client.get(tamper.start ?? `/api/auth/oauth/${provider}`)
  const url = new URL(start.headers.get('location')!)
  claims = {
    aud: `${provider === 'google' ? 'google' : 'ms'}-id`, exp: Date.now() / 1000 + 60, nonce: tamper.nonce ?? url.searchParams.get('nonce'), ...identity,
  }
  const reply = await client.get(`/api/auth/oauth/${provider}/callback?code=c&state=${tamper.state ?? url.searchParams.get('state')}`)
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
    ['a different state', { state: 'x'.repeat(43) }, {}],
    ['a different nonce', { nonce: 'x'.repeat(43) }, {}],
    ['a token for another app', {}, { aud: 'someone-else' }],
    ['an expired token', {}, { exp: 1 }],
    ['an unconfirmed google address', {}, { email_verified: false }],
  ])('refuses %s', async (_name, tamper, extra) => {
    const client = new Client(server.url)
    const { location } = await signIn(client, 'google', { sub: 'g-bad', email: 'bad@example.com', email_verified: true, ...extra }, tamper)
    expect(location).toMatch(/^\/login\?error=/)
    expect(await signedIn(client)).toBeNull()
  })

  it('never signs in to an existing account on the strength of an email address', async () => {
    const { email, userId } = await newCompany(server.url, 'Victim')
    for (const provider of ['google', 'microsoft'] as const) {
      const attacker = new Client(server.url)
      const { location } = await signIn(attacker, provider, { sub: `evil-${provider}`, email, email_verified: true })
      expect(location).toContain('error=')
      expect(await signedIn(attacker)).toBeNull()
    }
    expect(db.select().from(oauthAccounts).all().filter(row => row.userId === userId)).toEqual([])
  })

  it('connects from settings, then signs in to that same account', async () => {
    const { admin, email } = await newCompany(server.url, 'Acme')
    const start = '/api/auth/oauth/microsoft?link=1'
    expect((await signIn(admin, 'microsoft', { sub: 'ms-1', email: 'other@example.com' }, { start })).location).toBe('/settings/account')
    const fresh = new Client(server.url)
    await signIn(fresh, 'microsoft', { sub: 'ms-1', email: 'other@example.com' })
    expect(await signedIn(fresh)).toBe(email)

    const { admin: another } = await newCompany(server.url, 'Other')
    expect((await signIn(another, 'microsoft', { sub: 'ms-1' }, { start })).location).toContain('error=')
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
