import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { automations, users } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import { EVENTS, type EventType } from '../../shared/events'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import type { EventData } from './events'
import { notify } from './notifications'

export interface Condition {
  field: string
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than'
  value: string | number | boolean
}

interface Rule {
  name: string
  trigger: EventType
  conditions: Condition[]
  notify: string[]
  message: string
  active: boolean
}

interface StoredAction {
  type: string
  config: Record<string, unknown>
}

export function matches(conditions: Condition[], data: EventData): boolean {
  return conditions.every(({ field, operator, value }) => {
    const actual = data[field]
    if (actual === undefined || actual === null) return operator === 'not_equals'
    switch (operator) {
      case 'equals': return String(actual).toLowerCase() === String(value).toLowerCase()
      case 'not_equals': return String(actual).toLowerCase() !== String(value).toLowerCase()
      case 'contains': return String(actual).toLowerCase().includes(String(value).toLowerCase())
      case 'greater_than': return Number(actual) > Number(value)
      case 'less_than': return Number(actual) < Number(value)
    }
  })
}

const toActions = (rule: Pick<Rule, 'notify' | 'message'>): string =>
  JSON.stringify(rule.notify.map(userId => ({ type: 'send_notification', config: { userId, message: rule.message } }) satisfies StoredAction))

function fromRow(row: typeof automations.$inferSelect) {
  const actions = (JSON.parse(row.actions) as StoredAction[]).filter(action => action.type === 'send_notification')
  return {
    id: row.id,
    name: row.name,
    // null for a rule from v1 whose event is gone. it's switched off until someone picks another
    trigger: row.trigger in EVENTS ? row.trigger as EventType : null,
    conditions: JSON.parse(row.conditions) as Condition[],
    notify: actions.map(action => String(action.config.userId ?? '')).filter(Boolean),
    message: String(actions[0]?.config.message ?? ''),
    active: row.active,
    triggerCount: row.triggerCount,
    lastTriggeredAt: row.lastTriggeredAt,
  }
}

export function listAutomations(companyId: string) {
  return db.select().from(automations).where(eq(automations.companyId, companyId)).orderBy(desc(automations.createdAt)).all().map(fromRow)
}

function checkRecipients(companyId: string, ids: string[]) {
  const team = new Set(db.select({ id: users.id }).from(users).where(eq(users.companyId, companyId)).all().map(user => user.id))
  if (ids.some(id => !team.has(id))) fail(400, 'one of those people isn\'t on the team')
}

export function saveAutomation(actor: Actor, rule: Rule, id?: string) {
  checkRecipients(actor.companyId, rule.notify)
  const values = {
    name: rule.name, trigger: rule.trigger, conditions: JSON.stringify(rule.conditions), actions: toActions(rule), active: rule.active,
  }
  if (id) {
    const { changes } = db.update(automations).set(values).where(owned(automations, actor.companyId, id)).run()
    if (!changes) fail(404, 'no such rule')
  }
  const savedId = id ?? newId()
  if (!id) db.insert(automations).values({ id: savedId, companyId: actor.companyId, createdBy: actor.id, ...values }).run()
  audit(actor, id ? 'automation.updated' : 'automation.created', 'automation', savedId, { name: rule.name })
  return { id: savedId }
}

export function removeAutomation(actor: Actor, id: string) {
  const { changes } = db.delete(automations).where(owned(automations, actor.companyId, id)).run()
  if (!changes) fail(404, 'no such rule')
  audit(actor, 'automation.deleted', 'automation', id)
}

export function runAutomations(companyId: string, trigger: EventType, data: EventData) {
  const rows = db.select().from(automations)
    .where(and(eq(automations.companyId, companyId), eq(automations.trigger, trigger), eq(automations.active, true))).all()
  for (const row of rows) {
    const rule = fromRow(row)
    if (!matches(rule.conditions, data)) continue
    notify(companyId, rule.notify, {
      type: 'automation', title: rule.name, message: rule.message,
      link: data.date ? `/roster?date=${data.date}` : '/today',
    })
    db.update(automations).set({ triggerCount: sql`${automations.triggerCount} + 1`, lastTriggeredAt: new Date() })
      .where(eq(automations.id, row.id)).run()
  }
}
