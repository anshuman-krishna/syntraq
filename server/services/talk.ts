import { and, asc, desc, eq, lt } from 'drizzle-orm'
import { db } from '../db/client'
import { comments, messages, shifts, vehicles, workflows } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import { owned, type Actor } from './actor'
import { broadcast } from './live'
import { notify } from './notifications'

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

type Entity = 'shift' | 'vehicle' | 'workflow'
const TABLES = { shift: shifts, vehicle: vehicles, workflow: workflows }

function requireEntity(companyId: string, type: Entity, id: string) {
  const table = TABLES[type]
  if (!db.select({ id: table.id }).from(table).where(owned(table, companyId, id)).get()) fail(404, `that ${type} doesn't exist`)
}

export function listComments(companyId: string, entityType: Entity, entityId: string) {
  return db.select({
    id: comments.id, userId: comments.userId, userName: comments.userName, content: comments.content, resolved: comments.resolved, createdAt: comments.createdAt,
  }).from(comments)
    .where(and(eq(comments.companyId, companyId), eq(comments.entityType, entityType), eq(comments.entityId, entityId)))
    .orderBy(asc(comments.createdAt)).limit(200).all()
}

export function postComment(actor: Actor, entityType: Entity, entityId: string, content: string) {
  requireEntity(actor.companyId, entityType, entityId)
  const others = new Set(listComments(actor.companyId, entityType, entityId).map(comment => comment.userId))
  others.delete(actor.id)
  const id = newId()
  db.insert(comments).values({ id, companyId: actor.companyId, entityType, entityId, userId: actor.id, userName: actor.name, content }).run()
  broadcast(actor.companyId, { type: 'changed', topic: 'comments', by: actor.id })
  const shift = entityType === 'shift' ? db.select({ date: shifts.date }).from(shifts).where(eq(shifts.id, entityId)).get() : null
  notify(actor.companyId, [...others], {
    type: 'comment', title: `${actor.name} replied`, message: content.slice(0, 140),
    link: shift ? `/roster?date=${shift.date}&shift=${entityId}` : entityType === 'vehicle' ? '/fleet' : '/checklists',
  })
  return { id }
}

export function setCommentResolved(actor: Actor, id: string, resolved: boolean) {
  const { changes } = db.update(comments).set({ resolved }).where(owned(comments, actor.companyId, id)).run()
  if (!changes) fail(404, 'that comment is gone')
  broadcast(actor.companyId, { type: 'changed', topic: 'comments', by: actor.id })
}
