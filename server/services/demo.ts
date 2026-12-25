import { count, eq, inArray, isNotNull } from 'drizzle-orm'
import { db } from '../db/client'
import { seedCompany } from '../db/demoData'
import * as schema from '../db/schema'
import { newId } from '../utils/crypto'
import { env } from '../utils/env'
import { fail } from '../utils/fail'

export const LIFETIME_HOURS = 24
// more than one address can make in that time, so nobody can fill it for everybody else.
// a copy takes about 100 kB
export const MAX_AT_ONCE = 500

// a private copy of the sample company, so visitors can't see or break each other's
export function createDemo(timezone: string) {
  if (!env.demo) fail(404, 'there\'s no demo on this server')
  const running = db.select({ n: count() }).from(schema.companies).where(isNotNull(schema.companies.demoExpiresAt)).get()!.n
  if (running >= MAX_AT_ONCE) fail(503, 'the demo is full right now. try again later')
  return seedCompany(db, {
    timezone,
    now: new Date(),
    expiresAt: new Date(Date.now() + LIFETIME_HOURS * 3_600_000),
    domain: `harrowcreek-${newId().slice(0, 8)}.example`,
    passwordHash: null,
  })
}

// children first, because foreign keys are on
export function deleteCompany(companyId: string) {
  const { companies, users, webhooks } = schema
  db.transaction((tx) => {
    const members = tx.select({ id: users.id }).from(users).where(eq(users.companyId, companyId)).all().map(user => user.id)
    const hooks = tx.select({ id: webhooks.id }).from(webhooks).where(eq(webhooks.companyId, companyId)).all().map(hook => hook.id)
    tx.delete(schema.webhookLogs).where(inArray(schema.webhookLogs.webhookId, hooks)).run()
    for (const table of [
      schema.apiUsageLogs, schema.apiKeys, webhooks, schema.automations, schema.approvals, schema.comments, schema.messages, schema.notifications,
      schema.notificationPreferences, schema.auditLogs, schema.activities, schema.workflowRuns, schema.workflows, schema.maintenanceRecords,
      schema.shiftChanges, schema.shiftTemplates, schema.savedViews, schema.shifts, schema.vehicles, schema.employees, schema.invites, schema.subscriptions,
    ]) tx.delete(table).where(eq(table.companyId, companyId)).run()
    for (const table of [schema.sessions, schema.loginChallenges, schema.oauthAccounts, schema.passwordResetTokens, schema.userTotp]) {
      tx.delete(table).where(inArray(table.userId, members)).run()
    }
    tx.delete(users).where(eq(users.companyId, companyId)).run()
    tx.delete(companies).where(eq(companies.id, companyId)).run()
  })
}
