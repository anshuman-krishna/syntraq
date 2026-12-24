import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// each test file gets its own database, created by the real migrations
process.env.DATABASE_URL = `file:${join(mkdtempSync(join(tmpdir(), 'syntraq-')), 'test.sqlite')}`
process.env.NODE_ENV = 'test'
process.env.AUTH_SECRET = 'a-secret-that-is-only-used-in-tests'
process.env.NUXT_PUBLIC_APP_URL = 'http://localhost:3000'
for (const name of Object.keys(process.env)) {
  if (/^(STRIPE_|ANTHROPIC_|OAUTH_|EMAIL_|DEMO_|DEFAULT_PLAN|ERROR_WEBHOOK|TRUSTED_|PUBLIC_API|WEBHOOK_)/.test(name)) Reflect.deleteProperty(process.env, name)
}
