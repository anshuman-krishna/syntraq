import { and, asc, desc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { auditLogs, employees, shifts, users, vehicles } from '../db/schema'
import { shiftHours } from '../../shared/time'

export const EXPORTS = ['shifts', 'employees', 'vehicles', 'audit'] as const
export type ExportName = typeof EXPORTS[number]

type Row = Record<string, string | number | null>

const rowsFor: Record<ExportName, (companyId: string) => Row[]> = {
  shifts: companyId => db.select({ shift: shifts, crew: employees.name, vehicle: vehicles.name }).from(shifts)
    .innerJoin(employees, eq(employees.id, shifts.employeeId))
    .leftJoin(vehicles, eq(vehicles.id, shifts.vehicleId))
    .where(eq(shifts.companyId, companyId)).orderBy(asc(shifts.date), asc(shifts.startTime)).all()
    .map(({ shift, crew, vehicle }) => ({
      id: shift.id, date: shift.date, start: shift.startTime, end: shift.endTime, hours: shiftHours(shift),
      crew, vehicle, status: shift.status, notes: shift.notes,
    })),
  employees: companyId => db.select().from(employees).where(eq(employees.companyId, companyId)).orderBy(asc(employees.name)).all()
    .map(({ id, name, role, email, phone, hireDate, status }) => ({ id, name, role, email, phone, hireDate, status })),
  vehicles: companyId => db.select().from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(asc(vehicles.name)).all()
    .map(({ id, name, plate, type, status, mileage, inspectionDue }) => ({ id, name, plate, type, status, mileage, inspectionDue })),
  audit: companyId => db.select({ entry: auditLogs, user: users.name }).from(auditLogs)
    .innerJoin(users, and(eq(users.id, auditLogs.userId)))
    .where(eq(auditLogs.companyId, companyId)).orderBy(desc(auditLogs.createdAt)).limit(10_000).all()
    .map(({ entry, user }) => ({ at: entry.createdAt.toISOString(), user, action: entry.action, entityType: entry.entityType, entityId: entry.entityId })),
}

const COLUMNS: Record<ExportName, string[]> = {
  shifts: ['id', 'date', 'start', 'end', 'hours', 'crew', 'vehicle', 'status', 'notes'],
  employees: ['id', 'name', 'role', 'email', 'phone', 'hireDate', 'status'],
  vehicles: ['id', 'name', 'plate', 'type', 'status', 'mileage', 'inspectionDue'],
  audit: ['at', 'user', 'action', 'entityType', 'entityId'],
}

export function csvCell(value: string | number | null): string {
  if (value === null) return ''
  if (typeof value === 'number') return String(value)
  // spreadsheets run a cell that starts like a formula, and these cells hold what users typed.
  // a phone number may keep its plus sign.
  const text = /^[=+\-@\t\r]/.test(value) && !/^\+[\d\s().-]+$/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function buildExport(companyId: string, name: ExportName, format: 'csv' | 'json') {
  const rows = rowsFor[name](companyId)
  const columns = COLUMNS[name]
  const content = format === 'json'
    ? JSON.stringify(rows, null, 2)
    : [columns.join(','), ...rows.map(row => columns.map(column => csvCell(row[column] ?? null)).join(','))].join('\r\n')
  return {
    content,
    type: format === 'json' ? 'application/json' : 'text/csv; charset=utf-8',
    filename: `syntraq-${name}-${new Date().toISOString().slice(0, 10)}.${format}`,
  }
}
