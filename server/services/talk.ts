import { and, asc, desc, eq, lt } from 'drizzle-orm'
import { db } from '../db/client'
import { comments, messages } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import { owned, type Actor } from './actor'
import { broadcast } from './live'
import { notify } from './notifications'
import { findShift } from './roster'

const PAGE = 50

export function listMessages(companyId: string, channelId: string, before?: number) {
  const rows = db.select({
    id: messages.id, channelId: messages.channelId, userId: messages.userId, userName: messages.userName, content: messages.content, createdAt: messages.createdAt,
  }).from(messages)
    .where(and(eq(messages.companyId, companyId), eq(messages.channelId, channelId), before ? lt(messages.createdAt, new Date(before)) : undefined))
    .orderBy(desc(messages.createdAt)).limit(PAGE + 1).all()
  return { messages: rows.slice(0, PAGE).reverse(), more: rows.length > PAGE }
}

export function postMessage(actor: Actor, channelId: string, content: string) {
  const row = db.insert(messages).values({ id: newId(), companyId: actor.companyId, channelId, userId: actor.id, userName: actor.name, content }).returning().get()
  const message = { id: row.id, channelId, userId: actor.id, userName: actor.name, content, createdAt: row.createdAt.toISOString() }
  broadcast(actor.companyId, { type: 'message', message })
  return message
}

// v1's table takes a comment on anything. the only thing people comment on is a shift.
const onShift = (companyId: string, shiftId: string) =>
  and(eq(comments.companyId, companyId), eq(comments.entityType, 'shift'), eq(comments.entityId, shiftId))

export function listComments(companyId: string, shiftId: string) {
  return db.select({
    id: comments.id, userId: comments.userId, userName: comments.userName, content: comments.content, resolved: comments.resolved, createdAt: comments.createdAt,
  }).from(comments).where(onShift(companyId, shiftId)).orderBy(asc(comments.createdAt)).limit(200).all()
}

export function postComment(actor: Actor, shiftId: string, content: string) {
  const shift = findShift(actor.companyId, shiftId) ?? fail(404, 'that shift was deleted')
  const others = new Set(listComments(actor.companyId, shiftId).map(comment => comment.userId))
  others.delete(actor.id)
  const id = newId()
  db.insert(comments).values({ id, companyId: actor.companyId, entityType: 'shift', entityId: shiftId, userId: actor.id, userName: actor.name, content }).run()
  broadcast(actor.companyId, { type: 'changed', topic: 'comments', by: actor.id })
  notify(actor.companyId, [...others], {
    type: 'comment', title: `${actor.name} replied`, message: content.slice(0, 140), link: `/roster?date=${shift.date}&shift=${shiftId}`,
  })
  return { id }
}

export function setCommentResolved(actor: Actor, id: string, resolved: boolean) {
  const { changes } = db.update(comments).set({ resolved }).where(owned(comments, actor.companyId, id)).run()
  if (!changes) fail(404, 'that comment is gone')
  broadcast(actor.companyId, { type: 'changed', topic: 'comments', by: actor.id })
}
