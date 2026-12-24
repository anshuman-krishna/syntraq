import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { approvals, employees, maintenanceRecords, shifts, users, vehicles } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import { can } from '../../shared/access'
import { formatDay } from '../../shared/time'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import { emit } from './events'
import { broadcast } from './live'
import { notify } from './notifications'

type Entity = 'shift' | 'maintenance'

function subjectOf(companyId: string, type: string, id: string): { label: string, link: string } | null {
  if (type === 'shift') {
    const row = db.select({ shift: shifts, name: employees.name }).from(shifts)
      .innerJoin(employees, eq(employees.id, shifts.employeeId)).where(owned(shifts, companyId, id)).get()
    return row ? {
      label: `${row.name}, ${formatDay(row.shift.date)} ${row.shift.startTime} to ${row.shift.endTime}`,
      link: `/roster?date=${row.shift.date}&shift=${id}`,
    } : null
  }
  const row = db.select({ record: maintenanceRecords, name: vehicles.name }).from(maintenanceRecords)
    .innerJoin(vehicles, eq(vehicles.id, maintenanceRecords.vehicleId)).where(owned(maintenanceRecords, companyId, id)).get()
  return row ? { label: `${row.record.type} on ${row.name}, ${formatDay(row.record.date)}`, link: '/fleet' } : null
}

export function approvers(companyId: string) {
  return db.select({ id: users.id, name: users.name, role: users.role }).from(users)
    .where(and(eq(users.companyId, companyId), inArray(users.role, ['admin', 'manager']), isNull(users.disabledAt))).orderBy(users.name).all()
}

// whoever answers sign-offs sees them all, everyone else what they asked for themselves
export function listApprovals(actor: Actor & { role: string }) {
  const names = new Map(db.select({ id: users.id, name: users.name }).from(users).where(eq(users.companyId, actor.companyId)).all().map(u => [u.id, u.name]))
  const own = can(actor.role, 'approvals:resolve') ? undefined : eq(approvals.requestedBy, actor.id)
  return db.select().from(approvals).where(and(eq(approvals.companyId, actor.companyId), own)).orderBy(desc(approvals.createdAt)).limit(100).all()
    .map((row) => {
      const subject = subjectOf(actor.companyId, row.entityType, row.entityId)
      return {
        id: row.id, status: row.status, note: row.note, createdAt: row.createdAt, resolvedAt: row.resolvedAt,
        subject: subject?.label ?? `a ${row.entityType} that has been deleted`, link: subject?.link ?? null,
        requestedBy: names.get(row.requestedBy) ?? 'unknown', assignedTo: names.get(row.assignedTo) ?? 'unknown',
        mine: row.requestedBy === actor.id, forMe: row.assignedTo === actor.id,
      }
    })
}

export function requestApproval(actor: Actor, input: { entityType: Entity, entityId: string, assignedTo: string, note: string | null }) {
  const subject = subjectOf(actor.companyId, input.entityType, input.entityId) ?? fail(404, `that ${input.entityType} doesn't exist`)
  if (input.assignedTo === actor.id) fail(400, 'pick someone else to sign it off')
  if (!approvers(actor.companyId).some(person => person.id === input.assignedTo)) fail(400, 'only a manager or an admin can sign things off')
  const id = newId()
  db.insert(approvals).values({ id, companyId: actor.companyId, requestedBy: actor.id, ...input }).run()
  audit(actor, 'approval.requested', input.entityType, input.entityId)
  broadcast(actor.companyId, { type: 'changed', topic: 'approvals', by: actor.id })
  notify(actor.companyId, [input.assignedTo], { type: 'approval', title: `${actor.name} needs a sign-off`, message: subject.label, link: '/approvals' })
  emit(actor.companyId, 'approval.created', { id, entityType: input.entityType, entityId: input.entityId })
  return { id }
}

export function resolveApproval(actor: Actor & { role: string }, id: string, status: 'approved' | 'rejected') {
  const row = db.select().from(approvals).where(owned(approvals, actor.companyId, id)).get() ?? fail(404, 'that request is gone')
  if (row.requestedBy === actor.id) fail(403, 'someone else has to sign off what you asked for')
  if (row.assignedTo !== actor.id && !can(actor.role, 'company:manage')) fail(403, 'this one was sent to someone else')
  const { changes } = db.update(approvals).set({ status, resolvedAt: new Date() })
    .where(and(eq(approvals.id, id), eq(approvals.status, 'pending'))).run()
  if (!changes) fail(409, 'this was already answered')
  audit(actor, `approval.${status}`, row.entityType, row.entityId)
  broadcast(actor.companyId, { type: 'changed', topic: 'approvals', by: actor.id })
  const subject = subjectOf(actor.companyId, row.entityType, row.entityId)
  notify(actor.companyId, [row.requestedBy], { type: 'approval', title: `${actor.name} ${status} it`, message: subject?.label ?? row.entityType, link: '/approvals' })
  emit(actor.companyId, 'approval.resolved', { id, entityType: row.entityType, entityId: row.entityId, status })
}
