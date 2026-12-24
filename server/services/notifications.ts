import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { notificationPreferences, notifications, users } from '../db/schema'
import { newId } from '../utils/crypto'
import { NOTIFICATION_TYPES, type NotificationType } from '../../shared/events'
import { broadcast } from './live'

type Preferences = Record<NotificationType, boolean>

export function getPreferences(userId: string): Preferences {
  const row = db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)).get()
  const stored = JSON.parse(row?.preferences ?? '{}') as Partial<Preferences>
  return Object.fromEntries(Object.keys(NOTIFICATION_TYPES).map(type => [type, stored[type as NotificationType] ?? true])) as Preferences
}

export function setPreferences(userId: string, companyId: string, change: { [K in NotificationType]?: boolean | undefined }): Preferences {
  const preferences = { ...getPreferences(userId), ...change } as Preferences
  const values = { preferences: JSON.stringify(preferences), updatedAt: new Date() }
  db.insert(notificationPreferences).values({ userId, companyId, ...values })
    .onConflictDoUpdate({ target: notificationPreferences.userId, set: values }).run()
  return preferences
}

export interface Notice {
  type: NotificationType
  title: string
  message: string
  link: string
}

export function notify(companyId: string, userIds: string[], notice: Notice) {
  if (userIds.length === 0) return
  // ids can come from a stored rule, so make sure they still belong to this company
  const recipients = db.select({ id: users.id }).from(users)
    .where(and(eq(users.companyId, companyId), inArray(users.id, userIds), isNull(users.disabledAt))).all()
    .filter(user => getPreferences(user.id)[notice.type])
  if (recipients.length === 0) return
  db.insert(notifications).values(recipients.map(user => ({
    id: newId(), companyId, userId: user.id, type: notice.type, title: notice.title, message: notice.message,
    metadata: JSON.stringify({ link: notice.link }),
  }))).run()
  broadcast(companyId, { type: 'changed', topic: 'notifications', by: null })
}

export function listNotifications(userId: string) {
  const items = db.select().from(notifications).where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt)).limit(50).all()
    .map(({ id, type, title, message, read, createdAt, metadata }) => ({
      id, type, title, message, read, createdAt,
      link: (JSON.parse(metadata ?? '{}') as { link?: string }).link ?? null,
    }))
  const unread = db.select({ n: count() }).from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false))).get()!.n
  return { items, unread }
}

export function markRead(userId: string, id?: string) {
  db.update(notifications).set({ read: true })
    .where(and(eq(notifications.userId, userId), id ? eq(notifications.id, id) : undefined)).run()
}
