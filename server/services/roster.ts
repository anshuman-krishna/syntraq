import { and, asc, desc, eq, gte, inArray, lte, max, ne, or, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { companies, employees, maintenanceRecords, savedViews, shiftChanges, shifts, shiftTemplates, users, vehicles } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import type { SessionUser } from '../utils/session'
import { can } from '../../shared/access'
import { conflictsFor, conflictsOf, conflictWindow, findConflicts, type Conflict, type RosterFacts, type Shift } from '../../shared/roster'
import { addDays, daysBetween, formatDay, weekday } from '../../shared/time'
import { owned, type Actor } from './actor'
import { broadcast } from './live'
import { emit } from './events'
import { notify } from './notifications'
import { requireShiftRoom } from './plans'

const shiftColumns = {
  id: shifts.id, employeeId: shifts.employeeId, vehicleId: shifts.vehicleId, date: shifts.date, startTime: shifts.startTime,
  endTime: shifts.endTime, status: shifts.status, notes: shifts.notes, version: shifts.version,
}

const shiftsBetween = (companyId: string, from: string, to: string): Shift[] => db.select(shiftColumns).from(shifts)
  .where(and(eq(shifts.companyId, companyId), gte(shifts.date, from), lte(shifts.date, to)))
  .orderBy(asc(shifts.date), asc(shifts.startTime)).all()

export const findShift = (companyId: string, id: string): Shift | undefined =>
  db.select(shiftColumns).from(shifts).where(owned(shifts, companyId, id)).get()

function facts(companyId: string, from: string, to: string): RosterFacts {
  const company = db.select().from(companies).where(eq(companies.id, companyId)).get()!
  return {
    crew: db.select({ id: employees.id, name: employees.name, role: employees.role, status: employees.status })
      .from(employees).where(eq(employees.companyId, companyId)).orderBy(asc(employees.name)).all(),
    vehicles: db.select({
      id: vehicles.id, name: vehicles.name, plate: vehicles.plate, type: vehicles.type, status: vehicles.status,
      seats: vehicles.seats, inspectionDue: vehicles.inspectionDue, retired: vehicles.retired,
    }).from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(asc(vehicles.name)).all(),
    shopVisits: db.select({
      vehicleId: maintenanceRecords.vehicleId, date: maintenanceRecords.date, type: maintenanceRecords.type, status: maintenanceRecords.status,
    }).from(maintenanceRecords).where(and(
      eq(maintenanceRecords.companyId, companyId), ne(maintenanceRecords.status, 'completed'),
      gte(maintenanceRecords.date, from), lte(maintenanceRecords.date, to),
    )).all(),
    rules: { minRestHours: company.minRestHours, maxWeekHours: company.maxWeekHours },
  }
}

export function loadRoster(companyId: string, from: string, to: string) {
  const window = conflictWindow(from, to)
  return { shifts: shiftsBetween(companyId, window.from, window.to), ...facts(companyId, window.from, window.to) }
}

// the crew entries with this person's email address on them. nothing stops there being two.
export function crewIdsOf(user: Pick<SessionUser, 'companyId' | 'email'>): string[] {
  return db.select({ id: employees.id }).from(employees)
    .where(and(eq(employees.companyId, user.companyId), eq(sql`lower(${employees.email})`, user.email))).all().map(row => row.id)
}

// someone who can't change the roster is only told about their own shifts. how little
// rest a colleague gets is between them and whoever plans the week.
export function conflictsSeenBy(user: SessionUser, roster: RosterFacts & { shifts: Shift[] }): Conflict[] {
  const found = findConflicts(roster.shifts, roster)
  return can(user.role, 'roster:edit') ? found : conflictsOf(crewIdsOf(user), found, roster.shifts)
}

type Fields = Omit<Shift, 'id' | 'version'>
type Action = 'created' | 'updated' | 'deleted'

interface Change {
  id: string
  action: Action
  before: Shift | null
  after: Shift | null
}

const SCHEDULING = ['employeeId', 'vehicleId', 'date', 'startTime', 'endTime'] as const

function checkReferences(companyId: string, next: Fields, before: Shift | null) {
  if (next.employeeId !== before?.employeeId) {
    const person = db.select({ id: employees.id }).from(employees).where(owned(employees, companyId, next.employeeId)).get()
    if (!person) fail(404, 'that crew member doesn\'t exist')
  }
  if (next.vehicleId && next.vehicleId !== before?.vehicleId) {
    const vehicle = db.select({ retired: vehicles.retired }).from(vehicles).where(owned(vehicles, companyId, next.vehicleId)).get()
    if (!vehicle) fail(404, 'that vehicle doesn\'t exist')
    if (vehicle.retired) fail(409, 'that vehicle has been retired')
  }
}

// returns the warnings. a shift that was already in conflict can still have its notes or
// status changed, so this only runs when something that affects the schedule moves.
function checkConflicts(companyId: string, next: Shift, before: Shift | null): Conflict[] {
  const moved = !before || SCHEDULING.some(key => next[key] !== before[key])
    || (before.status === 'cancelled' && next.status !== 'cancelled')
  if (!moved) return []
  const roster = loadRoster(companyId, next.date, next.date)
  const conflicts = conflictsFor(next, roster.shifts, roster)
  const blocking = conflicts.filter(conflict => conflict.level === 'block')
  if (blocking[0]) fail(409, blocking[0].message, { conflicts: blocking })
  return conflicts
}

function nextVersion(shiftId: string, current: number): number {
  const last = db.select({ after: shiftChanges.after, before: shiftChanges.before }).from(shiftChanges)
    .where(eq(shiftChanges.shiftId, shiftId)).orderBy(desc(shiftChanges.seq)).get()
  const seen = [last?.after, last?.before].map(json => json ? (JSON.parse(json) as Shift).version : 0)
  return Math.max(current, ...seen) + 1
}

function record(actor: Actor, action: Action, before: Shift | null, after: Shift | null): Change {
  const last = db.select({ seq: max(shiftChanges.seq) }).from(shiftChanges).where(eq(shiftChanges.companyId, actor.companyId)).get()
  const id = newId()
  db.insert(shiftChanges).values({
    id, seq: (last?.seq ?? 0) + 1, companyId: actor.companyId, shiftId: (after ?? before)!.id, userId: actor.id, userName: actor.name, action,
    before: before && JSON.stringify(before), after: after && JSON.stringify(after),
  }).run()
  return { id, action, before, after }
}

// the three writes. better-sqlite3 is synchronous and has one connection, so what runs
// inside db.transaction() here can't interleave with another request.
function insertShift(actor: Actor, fields: Fields, id = newId()) {
  checkReferences(actor.companyId, fields, null)
  requireShiftRoom(actor.companyId, fields.date)
  const shift: Shift = { ...fields, id, version: nextVersion(id, 0) }
  const warnings = checkConflicts(actor.companyId, shift, null)
  db.insert(shifts).values({ ...shift, companyId: actor.companyId }).run()
  return { shift, warnings, change: record(actor, 'created', null, shift) }
}

function writeShift(actor: Actor, before: Shift, fields: Partial<Fields>) {
  const shift: Shift = { ...before, ...fields, version: before.version + 1 }
  if (shift.startTime === shift.endTime) fail(400, 'a shift can\'t start and end at the same time')
  checkReferences(actor.companyId, shift, before)
  const warnings = checkConflicts(actor.companyId, shift, before)
  const { id, ...values } = shift
  db.update(shifts).set(values).where(owned(shifts, actor.companyId, id)).run()
  return { shift, warnings, change: record(actor, 'updated', before, shift) }
}

function deleteShift(actor: Actor, before: Shift): Change {
  db.delete(shifts).where(owned(shifts, actor.companyId, before.id)).run()
  return record(actor, 'deleted', before, null)
}

const describe = (shift: Shift) => `${formatDay(shift.date)}, ${shift.startTime} to ${shift.endTime}`

// crew members who also sign in are matched by email address
function accountsFor(companyId: string, employeeIds: string[]): Map<string, string> {
  const rows = db.select({ employeeId: employees.id, userId: users.id }).from(employees)
    .innerJoin(users, and(eq(users.companyId, employees.companyId), eq(sql`lower(${employees.email})`, users.email)))
    .where(and(eq(employees.companyId, companyId), inArray(employees.id, employeeIds))).all()
  return new Map(rows.map(row => [row.employeeId, row.userId]))
}

function announce(actor: Actor, changes: Change[]) {
  if (changes.length === 0) return
  broadcast(actor.companyId, { type: 'changed', topic: 'roster', by: actor.id })
  const accounts = accountsFor(actor.companyId, [...new Set(changes.flatMap(c => [c.before?.employeeId, c.after?.employeeId]).filter(id => id !== undefined))])
  const tell = (employeeId: string, title: string, shift: Shift) => {
    const userId = accounts.get(employeeId)
    if (!userId || userId === actor.id) return
    notify(actor.companyId, [userId], { type: 'roster', title, message: describe(shift), link: `/roster?date=${shift.date}&shift=${shift.id}` })
  }
  for (const { before, after } of changes) {
    const shift = (after ?? before)!
    const { id, employeeId, vehicleId, date, startTime, endTime, status } = shift
    const data = { id, employeeId, vehicleId, date, startTime, endTime, status }
    const cancelled = !after || (after.status === 'cancelled' && before?.status !== 'cancelled')
    if (!before) emit(actor.companyId, 'shift.created', data)
    else if (cancelled) emit(actor.companyId, 'shift.cancelled', { ...data, status: 'cancelled' })
    else if (status === 'completed' && before.status !== 'completed') emit(actor.companyId, 'shift.completed', data)
    else emit(actor.companyId, 'shift.updated', data)

    if (before && after && before.employeeId !== after.employeeId) {
      tell(before.employeeId, 'a shift was taken off you', before)
      tell(after.employeeId, 'you have a new shift', after)
    } else if (cancelled) tell(employeeId, 'your shift was cancelled', shift)
    else if (!before) tell(employeeId, 'you have a new shift', shift)
    else if (SCHEDULING.some(key => before[key] !== shift[key])) tell(employeeId, 'your shift changed', shift)
  }
}

export function createShift(actor: Actor, fields: Fields) {
  const { shift, warnings, change } = db.transaction(() => insertShift(actor, fields))
  announce(actor, [change])
  return { shift, warnings, changeId: change.id }
}

type Patch = { [K in keyof Fields]?: Fields[K] | undefined }

export function updateShift(actor: Actor, id: string, version: number, patch: Patch) {
  const fields = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<Fields>
  const { shift, warnings, change } = db.transaction(() => {
    const before = findShift(actor.companyId, id) ?? fail(404, 'that shift was deleted')
    if (before.version !== version) fail(409, 'someone changed this shift while you had it open', { stale: true, shift: before })
    return writeShift(actor, before, fields)
  })
  announce(actor, [change])
  return { shift, warnings, changeId: change.id }
}

export function removeShift(actor: Actor, id: string) {
  const change = db.transaction(() => deleteShift(actor, findShift(actor.companyId, id) ?? fail(404, 'that shift was already deleted')))
  announce(actor, [change])
  return { changeId: change.id }
}

// puts shifts back to how they were before the given changes. the undo is recorded as a
// change of its own, so undoing an undo is a redo.
export function undoChanges(actor: Actor, changeIds: string[]) {
  const changes = db.transaction(() => {
    const rows = db.select().from(shiftChanges)
      .where(and(eq(shiftChanges.companyId, actor.companyId), inArray(shiftChanges.id, changeIds)))
      .orderBy(desc(shiftChanges.seq)).all()
    if (rows.length !== new Set(changeIds).size) fail(404, 'that change isn\'t in the history')
    return rows.map((row) => {
      const before = row.before ? JSON.parse(row.before) as Shift : null
      const after = row.after ? JSON.parse(row.after) as Shift : null
      const current = findShift(actor.companyId, row.shiftId)
      if (row.undone || current?.version !== after?.version) fail(409, 'that shift has changed since, so it can\'t be undone')
      db.update(shiftChanges).set({ undone: true }).where(eq(shiftChanges.id, row.id)).run()
      if (!before) return deleteShift(actor, current!)
      const { id, version: _version, ...fields } = before
      return current ? writeShift(actor, current, fields).change : insertShift(actor, fields, id).change
    })
  })
  announce(actor, changes)
  return { changeIds: changes.map(change => change.id), date: (changes[0]?.after ?? changes[0]?.before)?.date }
}

const changeColumns = {
  id: shiftChanges.id, seq: shiftChanges.seq, shiftId: shiftChanges.shiftId, userName: shiftChanges.userName, action: shiftChanges.action,
  before: shiftChanges.before, after: shiftChanges.after, undone: shiftChanges.undone, createdAt: shiftChanges.createdAt,
}

function parseChange<T extends { before: string | null, after: string | null }>(row: T) {
  return {
    ...row,
    before: row.before ? JSON.parse(row.before) as Shift : null,
    after: row.after ? JSON.parse(row.after) as Shift : null,
  }
}

export function shiftHistory(companyId: string, shiftId: string) {
  return db.select(changeColumns).from(shiftChanges)
    .where(and(eq(shiftChanges.companyId, companyId), eq(shiftChanges.shiftId, shiftId)))
    .orderBy(desc(shiftChanges.seq)).all().map(parseChange)
}

const MAX_CHANGES = 500

// every change that touched the range, oldest first, for stepping back through it
export function rosterChanges(companyId: string, from: string, to: string) {
  const within = (column: typeof shiftChanges.before | typeof shiftChanges.after) =>
    sql`json_extract(${column}, '$.date') between ${from} and ${to}`
  return db.select(changeColumns).from(shiftChanges)
    .where(and(eq(shiftChanges.companyId, companyId), or(within(shiftChanges.before), within(shiftChanges.after))))
    .orderBy(desc(shiftChanges.seq)).limit(MAX_CHANGES).all().reverse().map(parseChange)
}

// adds what fits and reports what doesn't, instead of failing the lot over one clash
function addMany(actor: Actor, wanted: Fields[]) {
  const changes: Change[] = []
  const skipped: string[] = []
  db.transaction(() => {
    for (const fields of wanted) {
      try {
        changes.push(insertShift(actor, fields).change)
      } catch (error) {
        const { statusCode, message, data } = error as { statusCode?: number, message: string, data?: { limit?: string } }
        if (statusCode === undefined || data?.limit) throw error
        skipped.push(message)
      }
    }
  })
  announce(actor, changes)
  return { added: changes.length, skipped, changeIds: changes.map(change => change.id) }
}

export function copyWeek(actor: Actor, from: string, to: string) {
  const offset = daysBetween(from, to)
  if (offset === 0 || offset % 7 !== 0) fail(400, 'pick a different week')
  const source = shiftsBetween(actor.companyId, from, addDays(from, 6)).filter(shift => shift.status !== 'cancelled')
  if (source.length === 0) fail(409, 'that week has no shifts to copy')
  return addMany(actor, source.map(({ id: _id, version: _version, ...shift }) => ({ ...shift, date: addDays(shift.date, offset), status: 'scheduled' as const })))
}

// templates

type Template = Omit<typeof shiftTemplates.$inferSelect, 'weekdays' | 'companyId' | 'createdBy' | 'createdAt'> & { weekdays: number[] }

export function listTemplates(companyId: string): Template[] {
  return db.select().from(shiftTemplates).where(eq(shiftTemplates.companyId, companyId)).orderBy(asc(shiftTemplates.name)).all()
    .map(({ id, name, employeeId, vehicleId, startTime, endTime, weekdays }) =>
      ({ id, name, employeeId, vehicleId, startTime, endTime, weekdays: JSON.parse(weekdays) as number[] }))
}

export function createTemplate(actor: Actor, input: Omit<Template, 'id'>): Template {
  checkReferences(actor.companyId, { ...input, date: '', status: 'scheduled', notes: null }, null)
  const id = newId()
  db.insert(shiftTemplates).values({ ...input, id, weekdays: JSON.stringify(input.weekdays), companyId: actor.companyId, createdBy: actor.id }).run()
  return { id, ...input }
}

export function removeTemplate(companyId: string, id: string) {
  const { changes } = db.delete(shiftTemplates).where(owned(shiftTemplates, companyId, id)).run()
  if (!changes) fail(404, 'that template is gone')
}

export function applyTemplate(actor: Actor, id: string, weekStart: string) {
  const template = listTemplates(actor.companyId).find(t => t.id === id) ?? fail(404, 'that template is gone')
  const dates = Array.from({ length: 7 }, (_, day) => addDays(weekStart, day)).filter(date => template.weekdays.includes(weekday(date)))
  const { employeeId, vehicleId, startTime, endTime } = template
  return addMany(actor, dates.map(date => ({ employeeId, vehicleId, startTime, endTime, date, status: 'scheduled' as const, notes: null })))
}

// saved views belong to one person

export function listViews(userId: string) {
  return db.select().from(savedViews).where(eq(savedViews.userId, userId)).orderBy(asc(savedViews.name)).all()
    .map(({ id, name, filters }) => ({ id, name, filters: JSON.parse(filters) as Record<string, unknown> }))
}

export function createView(actor: Actor, name: string, filters: Record<string, unknown>) {
  const id = newId()
  db.insert(savedViews).values({ id, name, userId: actor.id, companyId: actor.companyId, filters: JSON.stringify(filters) }).run()
  return { id, name, filters }
}

export function removeView(userId: string, id: string) {
  const { changes } = db.delete(savedViews).where(and(eq(savedViews.id, id), eq(savedViews.userId, userId))).run()
  if (!changes) fail(404, 'that view is gone')
}
