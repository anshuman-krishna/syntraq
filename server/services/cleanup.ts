import { lt } from 'drizzle-orm'
import { db } from '../db/client'
import { apiUsageLogs, companies, loginChallenges, passwordResetTokens, webhookLogs } from '../db/schema'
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
