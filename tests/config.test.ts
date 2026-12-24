import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { db } from '../server/db/client'
import { companies, users, userTotp, webhooks } from '../server/db/schema'
import { sealOldSecrets } from '../server/services/cleanup'
import { appSecret, seal, unseal } from '../server/utils/crypto'

const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? sources(join(dir, entry.name)) : [readFileSync(join(dir, entry.name), 'utf8')])

it('lists every variable the code reads in .env.example, and no others', () => {
  const read = new Set([...sources('server').join('\n').matchAll(/process\.env\.([A-Z_]+)/g)].map(match => match[1]!))
  read.delete('NODE_ENV')
  // built from the plan's name in services/billing.ts
  for (const plan of ['PRO', 'ENTERPRISE']) read.add(`STRIPE_PRICE_${plan}`)
  const listed = [...readFileSync('.env.example', 'utf8').matchAll(/^([A-Z_]+)=/gm)].map(match => match[1]!)
  expect(listed.toSorted()).toEqual([...read].sort())
})

afterEach(() => vi.unstubAllEnvs())

it.each([undefined, '', 'change-me-in-production', 'x'.repeat(31)])('won\'t run in production on the secret %j', (secret) => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('AUTH_SECRET', secret)
  expect(() => appSecret()).toThrow('AUTH_SECRET')
})

it('encrypts the secrets v1 stored readable, once there is a key that stays', () => {
  db.insert(companies).values({ id: 'c1', name: 'Old co' }).run()
  db.insert(users).values([{ id: 'u1', email: 'a@example.com', name: 'A', companyId: 'c1' }, { id: 'u2', email: 'b@example.com', name: 'B', companyId: 'c1' }]).run()
  const newer = seal('NEWSECRET')
  db.insert(userTotp).values([{ userId: 'u1', secret: 'OLDSECRET' }, { userId: 'u2', secret: newer }]).run()
  db.insert(webhooks).values({ id: 'w1', companyId: 'c1', url: 'https://example.com', eventTypes: '[]', secret: 'whsec_old' }).run()
  const stored = () => [...db.select().from(userTotp).all(), ...db.select().from(webhooks).all()].map(row => row.secret)

  sealOldSecrets()
  expect(stored()).toEqual(['OLDSECRET', newer, 'whsec_old'])
  vi.stubEnv('NODE_ENV', 'production')
  sealOldSecrets()
  expect(stored().map(unseal)).toEqual(['OLDSECRET', 'NEWSECRET', 'whsec_old'])
  expect(stored().join()).not.toMatch(/OLDSECRET|whsec_old/)
  expect(stored()[1]).toBe(newer)
})
