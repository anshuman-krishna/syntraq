import { eq } from 'drizzle-orm'
import { db, sqlite } from '../db/client'
import { companies } from '../db/schema'
import { env } from '../utils/env'
import type { SessionUser } from '../utils/session'
import type { Actor } from './actor'
import { audit } from './audit'
import { emailConfigured } from './email'
import { configuredProviders } from './oauth'
import { listPlans } from './plans'

export function getCompany(companyId: string) {
  return db.select({ name: companies.name, timezone: companies.timezone, minRestHours: companies.minRestHours, maxWeekHours: companies.maxWeekHours })
    .from(companies).where(eq(companies.id, companyId)).get()!
}

type Change = { [K in keyof ReturnType<typeof getCompany>]?: ReturnType<typeof getCompany>[K] | undefined }

export function updateCompany(actor: Actor, change: Change) {
  if (Object.keys(change).length > 0) {
    db.update(companies).set(change).where(eq(companies.id, actor.companyId)).run()
    audit(actor, 'company.updated', 'company', actor.companyId, change)
  }
  return getCompany(actor.companyId)
}

// what the interface needs to know before it draws anything
export function viewer(user: SessionUser | null) {
  return {
    user: user && {
      id: user.id, name: user.name, email: user.email, role: user.role, companyName: user.companyName, timezone: user.timezone, demo: user.demo,
    },
    // the front page lists them; nobody who is signed in sees it
    plans: user ? [] : listPlans(),
    // in development mails are printed, which is as good as sent
    has: { demo: env.demo, assistant: Boolean(env.anthropicKey), mail: emailConfigured() || !env.production, providers: configuredProviders() },
  }
}
export type Viewer = ReturnType<typeof viewer>

export function health() {
  sqlite.prepare('SELECT 1').get()
  return { status: 'ok' }
}
