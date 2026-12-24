import { and, asc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { employees, shifts, vehicles, workflows } from '../db/schema'
import type { ShiftStatus } from '../../shared/roster'

// the shapes integrations depend on. columns are listed so a new one in the schema
// doesn't turn up in the public api by itself.

interface Filter {
  id?: string | undefined
  date?: string | undefined
  status?: ShiftStatus | undefined
}

export function publicEmployees(companyId: string, { id }: Filter = {}) {
  return db.select({
    id: employees.id, name: employees.name, role: employees.role, email: employees.email, phone: employees.phone,
    hireDate: employees.hireDate, status: employees.status, createdAt: employees.createdAt,
  }).from(employees).where(and(eq(employees.companyId, companyId), id ? eq(employees.id, id) : undefined)).orderBy(asc(employees.name)).all()
}

export function publicShifts(companyId: string, { id, date, status }: Filter = {}) {
  return db.select({
    id: shifts.id, employeeId: shifts.employeeId, vehicleId: shifts.vehicleId, date: shifts.date, startTime: shifts.startTime, endTime: shifts.endTime,
    status: shifts.status, notes: shifts.notes, createdAt: shifts.createdAt,
  }).from(shifts).where(and(
    eq(shifts.companyId, companyId),
    id ? eq(shifts.id, id) : undefined, date ? eq(shifts.date, date) : undefined, status ? eq(shifts.status, status) : undefined,
  )).orderBy(asc(shifts.date), asc(shifts.startTime)).all()
}

export function publicVehicles(companyId: string, { id }: Filter = {}) {
  return db.select({
    id: vehicles.id, name: vehicles.name, plate: vehicles.plate, type: vehicles.type, status: vehicles.status, mileage: vehicles.mileage,
    seats: vehicles.seats, inspectionDue: vehicles.inspectionDue, createdAt: vehicles.createdAt,
  }).from(vehicles).where(and(eq(vehicles.companyId, companyId), id ? eq(vehicles.id, id) : undefined)).orderBy(asc(vehicles.name)).all()
}

export function publicWorkflows(companyId: string) {
  return db.select({
    id: workflows.id, name: workflows.name, description: workflows.description, steps: workflows.steps, status: workflows.status,
    createdAt: workflows.createdAt, updatedAt: workflows.updatedAt,
  }).from(workflows).where(eq(workflows.companyId, companyId)).orderBy(asc(workflows.name)).all()
}
