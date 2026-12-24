import { desc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { auditLogs, users } from '../db/schema'
import { newId } from '../utils/crypto'
import type { Actor } from './actor'

export function audit(actor: Actor, action: string, entityType: string, entityId?: string | null, metadata?: Record<string, unknown>) {
  db.insert(auditLogs).values({
    id: newId(),
    companyId: actor.companyId,
    userId: actor.id,
    action,
    entityType,
    entityId: entityId ?? null,
    metadata: metadata ? JSON.stringify(metadata) : null,
  }).run()
}

export function listAudit(companyId: string, limit = 200) {
  return db.select({ entry: auditLogs, userName: users.name })
    .from(auditLogs)
    .innerJoin(users, eq(users.id, auditLogs.userId))
    .where(eq(auditLogs.companyId, companyId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .all()
    .map(({ entry, userName }) => ({
      ...entry,
      userName,
      metadata: entry.metadata ? JSON.parse(entry.metadata) as Record<string, unknown> : null,
    }))
}
