import { eq, lt, notLike } from 'drizzle-orm'
import { db } from '../db/client'
import { apiUsageLogs, companies, loginChallenges, passwordResetTokens, userTotp, webhookLogs, webhooks } from '../db/schema'
import { seal, SEALED } from '../utils/crypto'
import { env } from '../utils/env'
import { log } from '../utils/log'
import { deleteExpiredSessions } from '../utils/session'
import { deleteCompany } from './demo'

const HOUR = 3_600_000
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * HOUR)

export function cleanUp() {
  const now = new Date()
  deleteExpiredSessions()
  db.delete(loginChallenges).where(lt(loginChallenges.expiresAt, now)).run()
  db.delete(passwordResetTokens).where(lt(passwordResetTokens.expiresAt, now)).run()
  db.delete(webhookLogs).where(lt(webhookLogs.createdAt, daysAgo(30))).run()
  db.delete(apiUsageLogs).where(lt(apiUsageLogs.createdAt, daysAgo(90))).run()
  const expired = db.select({ id: companies.id }).from(companies).where(lt(companies.demoExpiresAt, now)).all()
  for (const { id } of expired) deleteCompany(id)
}

// v1 stored these readable, and a migration has no key to encrypt them with. only in
// production, where the key is sure to be the one that stays.
export function sealOldSecrets() {
  if (!env.production) return
  db.transaction((tx) => {
    for (const { id, secret } of tx.select().from(webhooks).where(notLike(webhooks.secret, `${SEALED}%`)).all()) {
      tx.update(webhooks).set({ secret: seal(secret) }).where(eq(webhooks.id, id)).run()
    }
    for (const { userId, secret } of tx.select().from(userTotp).where(notLike(userTotp.secret, `${SEALED}%`)).all()) {
      tx.update(userTotp).set({ secret: seal(secret) }).where(eq(userTotp.userId, userId)).run()
    }
  })
}

export function startCleanup(): () => void {
  const run = () => {
    try {
      cleanUp()
    } catch (error) {
      log.error('cleanup failed', { reason: (error as Error).message })
    }
  }
  run()
  const timer = setInterval(run, HOUR)
  timer.unref()
  return () => clearInterval(timer)
}
