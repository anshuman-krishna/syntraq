import { createHmac } from 'node:crypto'
import { and, count, desc, eq, inArray } from 'drizzle-orm'
import { db } from '../db/client'
import { users, webhookLogs, webhooks } from '../db/schema'
import { newId, newToken, seal, UnreadableSecret, unseal } from '../utils/crypto'
import { fail } from '../utils/fail'
import { log } from '../utils/log'
import { BlockedAddress, checkOutboundUrl, postJson } from '../utils/outbound'
import type { EventType } from '../../shared/events'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import type { EventData } from './events'
import { notify } from './notifications'

const MAX_WEBHOOKS = 10
const GIVE_UP_AFTER = 10
// kept in memory, so a restart drops the retries that were waiting
const RETRY_DELAYS = [30_000, 5 * 60_000]

type Row = typeof webhooks.$inferSelect

interface Input {
  url: string
  eventTypes: EventType[]
  active: boolean
}

function checkUrl(url: string) {
  try {
    checkOutboundUrl(url)
  } catch (error) {
    fail(400, error instanceof BlockedAddress ? error.message : 'that isn\'t a url')
  }
}

const find = (companyId: string, id: string): Row => db.select().from(webhooks).where(owned(webhooks, companyId, id)).get()
  ?? fail(404, 'no such webhook')

export function listWebhooks(companyId: string) {
  return db.select().from(webhooks).where(eq(webhooks.companyId, companyId)).orderBy(desc(webhooks.createdAt)).all()
    .map(({ id, url, eventTypes, active, failureCount, lastTriggeredAt }) =>
      ({ id, url, eventTypes: JSON.parse(eventTypes) as string[], active, failureCount, lastTriggeredAt }))
}

export function createWebhook(actor: Actor, input: Input) {
  checkUrl(input.url)
  const existing = db.select({ n: count() }).from(webhooks).where(eq(webhooks.companyId, actor.companyId)).get()!.n
  if (existing >= MAX_WEBHOOKS) fail(409, `a company can have ${MAX_WEBHOOKS} webhooks`)
  const secret = `whsec_${newToken()}`
  const id = newId()
  db.insert(webhooks).values({
    id, companyId: actor.companyId, url: input.url, eventTypes: JSON.stringify(input.eventTypes), active: input.active, secret: seal(secret),
  }).run()
  audit(actor, 'webhook.created', 'webhook', id, { host: new URL(input.url).host })
  return { id, secret }
}

export function updateWebhook(actor: Actor, id: string, input: Input) {
  checkUrl(input.url)
  const row = find(actor.companyId, id)
  db.update(webhooks).set({
    url: input.url, eventTypes: JSON.stringify(input.eventTypes), active: input.active,
    failureCount: input.active && !row.active ? 0 : row.failureCount,
  }).where(eq(webhooks.id, row.id)).run()
  audit(actor, 'webhook.updated', 'webhook', id)
}

export function removeWebhook(actor: Actor, id: string) {
  const row = find(actor.companyId, id)
  db.transaction((tx) => {
    tx.delete(webhookLogs).where(eq(webhookLogs.webhookId, row.id)).run()
    tx.delete(webhooks).where(eq(webhooks.id, row.id)).run()
  })
  audit(actor, 'webhook.deleted', 'webhook', id)
}

export function webhookDeliveries(companyId: string, id: string) {
  find(companyId, id)
  return db.select({
    id: webhookLogs.id, eventType: webhookLogs.eventType, status: webhookLogs.status,
    responseTime: webhookLogs.responseTime, error: webhookLogs.error, createdAt: webhookLogs.createdAt,
  }).from(webhookLogs).where(eq(webhookLogs.webhookId, id)).orderBy(desc(webhookLogs.createdAt)).limit(50).all()
}

// the timestamp is signed too, so a receiver can turn away an old request sent again
export function sign(secret: string, timestamp: number, body: string): string {
  return `t=${timestamp},v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`
}

// connection errors describe whatever answered, which could be used to look around a
// network. callers only learn which kind of failure it was.
function reasonFor(error: unknown): string {
  if (error instanceof BlockedAddress || error instanceof UnreadableSecret) return error.message
  const { name, code } = error as { name?: string, code?: string }
  if (name === 'TimeoutError' || name === 'AbortError') return 'no answer within 5 seconds'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'the host name didn\'t resolve'
  return 'couldn\'t connect'
}

interface Delivery {
  id: string
  event: string
  createdAt: string
  data: EventData
}

// made once and sent as it is on every try, so a receiver can tell a repeat
const newDelivery = (event: string, data: EventData): Delivery => ({ id: newId(), event, createdAt: new Date().toISOString(), data })

async function send(row: Row, delivery: Delivery) {
  const body = JSON.stringify(delivery)
  const started = Date.now()
  let status = 0
  let error: string | null = null
  try {
    status = await postJson(row.url, body, {
      'x-syntraq-event': delivery.event,
      'x-syntraq-delivery': delivery.id,
      'x-syntraq-signature': sign(unseal(row.secret), Math.floor(started / 1000), body),
    })
  } catch (cause) {
    error = reasonFor(cause)
  }
  const result = { ok: status >= 200 && status < 300, status, responseTime: Date.now() - started, error }
  const { status: code, responseTime } = result
  // the webhook may have been removed while the request was out
  if (db.select({ id: webhooks.id }).from(webhooks).where(eq(webhooks.id, row.id)).get()) {
    db.insert(webhookLogs).values({ id: newId(), webhookId: row.id, companyId: row.companyId, eventType: delivery.event, status: code, responseTime, error }).run()
  }
  return result
}

// a failed test shouldn't count towards switching a working endpoint off
export function testWebhook(companyId: string, id: string) {
  return send(find(companyId, id), newDelivery('test', { message: 'a test from syntraq' }))
}

async function attempt(webhookId: string, delivery: Delivery, tries: number) {
  const row = db.select().from(webhooks).where(eq(webhooks.id, webhookId)).get()
  if (!row?.active) return
  const { ok } = await send(row, delivery)
  if (ok) {
    db.update(webhooks).set({ failureCount: 0, lastTriggeredAt: new Date() }).where(eq(webhooks.id, webhookId)).run()
    return
  }
  const delay = RETRY_DELAYS[tries]
  if (delay !== undefined) {
    setTimeout(() => void attempt(webhookId, delivery, tries + 1).catch(logFailure), delay).unref()
    return
  }
  const failureCount = row.failureCount + 1
  const active = failureCount < GIVE_UP_AFTER
  db.update(webhooks).set({ failureCount, active }).where(eq(webhooks.id, webhookId)).run()
  if (active) return
  const admins = db.select({ id: users.id }).from(users).where(and(eq(users.companyId, row.companyId), inArray(users.role, ['admin']))).all()
  notify(row.companyId, admins.map(admin => admin.id), {
    type: 'automation', title: 'webhook switched off', link: '/settings/integrations',
    message: `${new URL(row.url).host} failed ${GIVE_UP_AFTER} deliveries in a row`,
  })
}

const logFailure = (error: Error) => log.error('webhook delivery failed', { reason: error.message })

export function deliver(companyId: string, eventType: EventType, data: EventData) {
  const rows = db.select().from(webhooks).where(and(eq(webhooks.companyId, companyId), eq(webhooks.active, true))).all()
  for (const row of rows) {
    if (!(JSON.parse(row.eventTypes) as string[]).includes(eventType)) continue
    void attempt(row.id, newDelivery(eventType, data), 0).catch(logFailure)
  }
}
