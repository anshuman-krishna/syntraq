import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { appSecret } from '../server/utils/crypto'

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
