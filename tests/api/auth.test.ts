import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '../../server/db/client'
import { companies, sessions, users } from '../../server/db/schema'
import { makeResetLink } from '../../server/services/accounts'
import * as email from '../../server/services/email'
import { fromBase32, totp } from '../../server/services/mfa'
import { newId, sha256 } from '../../server/utils/crypto'
import { LIMITS, resetLimits } from '../../server/utils/limit'
import { Client, newCompany, newMember, PASSWORD, startServer } from '../server'

let server: Awaited<ReturnType<typeof startServer>>
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())
beforeEach(resetLimits)

const me = async (client: Client) => (await client.get<{ user: { role: string } | null }>('/api/auth/me')).body.user

describe('signing in', () => {
  it('registers a company, signs out and signs back in', async () => {
    const { admin, email: address } = await newCompany(server.url, 'Acme')
    expect((await me(admin))?.role).toBe('admin')
    await admin.post('/api/auth/logout')
    expect(await me(admin)).toBeNull()
    expect((await admin.post('/api/auth/login', { email: address.toUpperCase(), password: PASSWORD })).body).toEqual({ code: false })
    expect((await me(admin))?.role).toBe('admin')
  })

  it('sets a cookie scripts and other sites can\'t use, and stores only its hash', async () => {
    const { email: address, userId } = await newCompany(server.url, 'Acme')
    const client = new Client(server.url)
    const reply = await client.post('/api/auth/login', { email: address, password: PASSWORD })
    const cookie = reply.headers.getSetCookie().find(value => value.startsWith('syntraq='))!
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
    const stored = db.select().from(sessions).where(eq(sessions.userId, userId)).all().map(row => row.id)
    expect(stored).toContain(sha256(client.cookies.get('syntraq')!))
    expect(stored).not.toContain(client.cookies.get('syntraq'))
  })

  it('uses a secure __Host- cookie on https', async () => {
    process.env.NUXT_PUBLIC_APP_URL = 'https://ops.example.com'
    try {
      const reply = await new Client(server.url).post('/api/auth/register', { email: 'https@example.com', password: PASSWORD, name: 'n', companyName: 'c' })
      expect(reply.headers.getSetCookie().join()).toMatch(/^__Host-syntraq=.*Path=\/; HttpOnly; Secure/)
      expect(reply.headers.get('strict-transport-security')).toContain('max-age')
    } finally {
      process.env.NUXT_PUBLIC_APP_URL = 'http://localhost:3000'
    }
  })

  it('gives the same answer for a wrong password and an unknown address', async () => {
    const { email: address } = await newCompany(server.url, 'Acme')
    const client = new Client(server.url)
    const wrong = await client.post('/api/auth/login', { email: address, password: 'not the password' })
    const unknown = await client.post('/api/auth/login', { email: 'nobody@example.com', password: 'not the password' })
    expect([wrong.status, wrong.text]).toEqual([401, unknown.text])
  })

  it('stops guessing against one account no matter where it comes from', async () => {
    const { email: address } = await newCompany(server.url, 'Acme')
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) {
      const client = new Client(server.url, { 'x-forwarded-for': `203.0.113.${i}` })
      statuses.push((await client.post('/api/auth/login', { email: address, password: `guess number ${i}` })).status)
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401))
    expect(statuses.slice(10)).toEqual([429, 429])
  })

  it('refuses a second account for an address', async () => {
    const { email: address } = await newCompany(server.url, 'Acme')
    const reply = await new Client(server.url).post('/api/auth/register', { email: address, password: PASSWORD, name: 'x', companyName: 'y' })
    expect(reply.status).toBe(409)
  })

  it('ends sessions that expired, were revoked, or belong to someone switched off', async () => {
    const { admin, companyId } = await newCompany(server.url, 'Acme')
    const expired = await newMember(server.url, companyId, 'operator')
    db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, expired.id)).run()
    expect(await me(expired.client)).toBeNull()

    const disabled = await newMember(server.url, companyId, 'operator')
    expect((await admin.patch(`/api/team/${disabled.id}`, { disabled: true })).status).toBe(200)
    expect(await me(disabled.client)).toBeNull()
    expect((await disabled.client.post('/api/auth/login', { email: disabled.email, password: PASSWORD })).status).toBe(401)

    const second = await newMember(server.url, companyId, 'operator')
    const elsewhere = new Client(server.url)
    await elsewhere.post('/api/auth/login', { email: second.email, password: PASSWORD })
    const { body: list } = await second.client.get<{ id: string, current: boolean }[]>('/api/auth/sessions')
    expect(list).toHaveLength(2)
    await second.client.delete(`/api/auth/sessions/${list.find(session => !session.current)!.id}`)
    expect(await me(elsewhere)).toBeNull()
    expect(await me(second.client)).not.toBeNull()
  })

  it('keeps a session alive while it is used', async () => {
    const { admin, userId } = await newCompany(server.url, 'Acme')
    const soon = new Date(Date.now() + 3 * 86_400_000)
    db.update(sessions).set({ expiresAt: soon }).where(eq(sessions.userId, userId)).run()
    await admin.get('/api/auth/me')
    expect(db.select().from(sessions).where(eq(sessions.userId, userId)).get()!.expiresAt.getTime()).toBeGreaterThan(soon.getTime() + 20 * 86_400_000)
  })
})

describe('passwords', () => {
  it('needs the current one to change it, and signs out everywhere else', async () => {
    const { admin, email: address } = await newCompany(server.url, 'Acme')
    const elsewhere = new Client(server.url)
    await elsewhere.post('/api/auth/login', { email: address, password: PASSWORD })
    expect((await admin.put('/api/auth/password', { password: 'wrong password', next: 'a brand new password' })).status).toBe(403)
    expect((await admin.put('/api/auth/password', { next: 'a brand new password' })).status).toBe(403)
    expect((await admin.put('/api/auth/password', { password: PASSWORD, next: 'short' })).status).toBe(400)
    expect((await admin.put('/api/auth/password', { password: PASSWORD, next: 'a brand new password' })).status).toBe(200)
    expect(await me(admin)).not.toBeNull()
    expect(await me(elsewhere)).toBeNull()
  })

  it('resets once by link, and never says whether an address is known', async () => {
    const send = vi.spyOn(email, 'sendMail').mockResolvedValue(true)
    const { admin, email: address } = await newCompany(server.url, 'Acme')
    const stranger = new Client(server.url)
    const known = await stranger.post('/api/auth/password-reset/request', { email: address })
    const unknown = await stranger.post('/api/auth/password-reset/request', { email: 'nobody@example.com' })
    expect([known.status, known.text]).toEqual([unknown.status, unknown.text])
    expect(send).toHaveBeenCalledTimes(1)
    const link = send.mock.calls[0]![0].link!.url
    send.mockRestore()
    // in the fragment, so it isn't sent to the server or passed on as a referrer
    const token = new URL(link).hash.slice(1)
    expect(token.length).toBeGreaterThan(30)

    const confirm = () => stranger.post('/api/auth/password-reset/confirm', { token, password: 'picked after a reset' })
    expect((await confirm()).status).toBe(200)
    expect((await confirm()).status).toBe(400)
    expect(await me(admin)).toBeNull()
    expect((await stranger.post('/api/auth/login', { email: address, password: 'picked after a reset' })).status).toBe(200)
  })

  // npm run reset-link, for a server without mail
  it('lets whoever runs the server make a link, and only the newest one works', async () => {
    const company = await newCompany(server.url, 'Acme')
    const stranger = new Client(server.url)
    const confirm = (url: string) => stranger.post('/api/auth/password-reset/confirm', { token: new URL(url).hash.slice(1), password: 'picked after a reset' })
    const older = makeResetLink(company.email)!
    const newer = makeResetLink(company.email)!
    expect((await confirm(older.url)).status).toBe(400)
    expect((await confirm(newer.url)).status).toBe(200)

    expect(makeResetLink('nobody@example.com')).toBeNull()
    db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.userId)).run()
    expect(makeResetLink(company.email)).toBeNull()
  })
})

describe('two-step sign-in', () => {
  const code = (secret: string, offset = 0) => totp(fromBase32(secret), Math.floor(Date.now() / 30_000) + offset)

  async function withMfa() {
    const company = await newCompany(server.url, 'Acme')
    const { body: { secret } } = await company.admin.post<{ secret: string }>('/api/auth/mfa', { password: PASSWORD })
    const { body: { recoveryCodes } } = await company.admin.post<{ recoveryCodes: string[] }>('/api/auth/mfa/confirm', { code: code(secret) })
    const client = new Client(server.url)
    return { ...company, client, secret, recoveryCodes, password: () => client.post('/api/auth/login', { email: company.email, password: PASSWORD }) }
  }

  it('gives no session until the code is right', async () => {
    const { client, password, secret } = await withMfa()
    const first = await password()
    expect(first.body).toEqual({ code: true })
    expect(client.cookies.has('syntraq')).toBe(false)
    expect((await client.get('/api/today')).status).toBe(401)
    expect((await client.post('/api/auth/code', { code: '000000' })).status).toBe(401)
    expect((await client.post('/api/auth/code', { code: code(secret, 1) })).status).toBe(200)
    expect(await me(client)).not.toBeNull()
  })

  it('takes each code once', async () => {
    const { client, password, secret, recoveryCodes } = await withMfa()
    await password()
    // the code that switched it on has been used
    expect((await client.post('/api/auth/code', { code: code(secret) })).status).toBe(401)
    expect((await client.post('/api/auth/code', { code: recoveryCodes[0]!.toUpperCase() })).status).toBe(200)
    await password()
    expect((await client.post('/api/auth/code', { code: recoveryCodes[0] })).status).toBe(401)
    expect((await client.get<{ recoveryCodesLeft: number }>('/api/auth/mfa')).status).toBe(200)
  })

  it('gives up after ten wrong codes, even if the next one is right', async () => {
    const { client, password, secret } = await withMfa()
    for (let round = 0; round < 2; round++) {
      await password()
      for (let i = 0; i < 5; i++) expect((await client.post('/api/auth/code', { code: '000000' })).status).toBe(401)
      expect((await client.post('/api/auth/code', { code: '000000' })).status).toBe(429)
    }
    // signing in again buys no more guesses
    await password()
    expect((await client.post('/api/auth/code', { code: code(secret, 1) })).status).toBe(429)
    expect(await me(client)).toBeNull()
  })

  it('can\'t be switched off or replaced by someone holding only the session', async () => {
    const { admin } = await withMfa()
    expect((await admin.post('/api/auth/mfa')).status).toBe(403)
    expect((await admin.post('/api/auth/mfa', { password: PASSWORD })).status).toBe(409)
    expect((await admin.delete('/api/auth/mfa', {})).status).toBe(403)
    expect((await admin.delete('/api/auth/mfa', { password: PASSWORD })).status).toBe(200)
    expect((await admin.get('/api/auth/mfa')).body).toEqual({ enabled: false, recoveryCodesLeft: 0, proof: 'password' })
  })

  it('can\'t be switched on by someone holding only the session, which would lock the owner out', async () => {
    const { admin } = await newCompany(server.url, 'Acme')
    expect((await admin.post('/api/auth/mfa')).status).toBe(403)
    expect((await admin.post('/api/auth/mfa', { password: 'not the password' })).status).toBe(403)
    expect((await admin.post('/api/auth/mfa', { password: PASSWORD })).status).toBe(200)
  })
})

describe('request checks', () => {
  it('turns away changes that another site caused', async () => {
    const { admin } = await newCompany(server.url, 'Acme')
    const post = (headers: Record<string, string>) => admin.post('/api/auth/logout', {}, headers)
    expect((await post({ origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post({ 'sec-fetch-site': 'same-site' })).status).toBe(403)
    expect((await post({ origin: 'null' })).status).toBe(403)
    expect(await me(admin)).not.toBeNull()
    expect((await post({ 'sec-fetch-site': 'same-origin' })).status).toBe(200)
  })

  it('turns away a change that says nothing about where it came from', async () => {
    const reply = await fetch(`${server.url}/api/auth/logout`, { method: 'POST' })
    expect(reply.status).toBe(403)
  })

  it('sends the security headers, errors included', async () => {
    const { headers, status } = await new Client(server.url).get('/api/today')
    expect(status).toBe(401)
    expect(headers.get('content-security-policy')).toMatch(/script-src 'self' 'nonce-[^']+';/)
    expect(headers.get('content-security-policy')).not.toMatch(/script-src[^;]*unsafe/)
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('cache-control')).toBe('no-store')
    expect(headers.get('x-request-id')).toBeTruthy()
  })

  it('answers bad input with a 400, not a stack trace', async () => {
    const client = new Client(server.url)
    expect((await client.post('/api/auth/login', '{not json')).status).toBe(400)
    expect((await client.post('/api/auth/login', { email: 'x' })).status).toBe(400)
    expect((await client.post('/api/auth/login', { email: ['a'], password: {} })).status).toBe(400)
    expect((await client.post('/api/auth/login', { email: 'a@example.com', password: 'x'.repeat(300_000) })).status).toBe(413)
  })

  it('counts people one by one, so a busy colleague at the same address stops nobody else', async () => {
    const { admin, companyId } = await newCompany(server.url, 'Acme')
    const { client: colleague } = await newMember(server.url, companyId, 'manager')
    for (let i = 0; i < LIMITS.person.max; i++) await me(admin)
    expect((await admin.get('/api/auth/me')).status).toBe(429)
    expect((await colleague.get('/api/auth/me')).status).toBe(200)
  })

  it('gives a made-up cookie no allowance of its own', async () => {
    const { admin } = await newCompany(server.url, 'Acme')
    resetLimits()
    const madeUp = async () => (await new Client(server.url, { cookie: `syntraq=${newId()}` }).get('/api/auth/me')).status
    for (let i = 0; i < LIMITS.visitor.max; i++) expect(await madeUp()).toBe(200)
    expect(await madeUp()).toBe(429)
    // whoever is signed in there carries on, until the address itself has sent too much
    expect((await admin.get('/api/auth/me')).status).toBe(200)
    for (let sent = LIMITS.visitor.max; sent < LIMITS.address.max; sent += 100) await Promise.all(Array.from({ length: 100 }, madeUp))
    expect((await admin.get('/api/auth/me')).status).toBe(429)
  })

  it('ignores x-forwarded-for unless told about a proxy', async () => {
    const send = async (i: number) => (await new Client(server.url, { 'x-forwarded-for': `198.51.100.${i}` }).post('/api/auth/register', {})).status
    for (let i = 0; i < 300; i++) await send(i)
    expect(await send(300)).toBe(429)
    process.env.TRUSTED_PROXIES = '1'
    try {
      expect(await send(301)).toBe(400)
    } finally {
      delete process.env.TRUSTED_PROXIES
    }
  })

  it('counts an ipv6 network as one visitor', async () => {
    process.env.TRUSTED_PROXIES = '1'
    try {
      const send = async (from: string) => (await new Client(server.url, { 'x-forwarded-for': from }).post('/api/auth/login', { email: `${newId()}@example.com`, password: 'x' })).status
      for (let i = 0; i < 20; i++) await send(`2600:1f18:22:aa00::${i.toString(16)}`)
      expect(await send('2600:1f18:22:aa00:dead:beef:0:1')).toBe(429)
      expect(await send('2600:1f18:22:aa01::1')).toBe(401)
    } finally {
      delete process.env.TRUSTED_PROXIES
    }
  })
})

it('stops a demo session once the demo has run out', async () => {
  const { admin, companyId } = await newCompany(server.url, 'Acme')
  db.update(companies).set({ demoExpiresAt: new Date(Date.now() - 1) }).where(eq(companies.id, companyId)).run()
  expect(await me(admin)).toBeNull()
  expect(db.select().from(users).where(eq(users.companyId, companyId)).all()).toHaveLength(1)
})
