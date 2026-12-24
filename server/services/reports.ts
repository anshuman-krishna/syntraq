import { asc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { employees, vehicles } from '../db/schema'
import type { SessionUser } from '../utils/session'
import { findConflicts, type Shift } from '../../shared/roster'
import { addDays, daysBetween, minutesNowIn, shiftHours, span, todayIn, weekStart } from '../../shared/time'
import { loadRoster } from './roster'

// what a dispatcher wants to know on opening the app
export function today(user: SessionUser) {
  const date = todayIn(user.timezone)
  // to the end of next week
  const until = addDays(weekStart(date), 13)
  const roster = loadRoster(user.companyId, date, until)
  const now = minutesNowIn(user.timezone)
  const live = roster.shifts.filter(shift => shift.status !== 'cancelled')
  const crew = new Map(roster.crew.map(person => [person.id, person]))
  const vehicle = new Map(roster.vehicles.map(v => [v.id, v]))
  const view = (shift: Shift) => ({
    ...shift, crewName: crew.get(shift.employeeId)?.name ?? '', vehicleName: shift.vehicleId ? vehicle.get(shift.vehicleId)?.name ?? null : null,
  })

  const me = db.select({ id: employees.id, email: employees.email }).from(employees).where(eq(employees.companyId, user.companyId)).all()
    .find(person => person.email.toLowerCase() === user.email)
  const ofDay = live.filter(shift => shift.date === date || (shift.date === addDays(date, -1) && span(shift).end > now))
  return {
    date,
    until,
    now,
    shifts: ofDay.map(view),
    late: ofDay.filter(shift => shift.status === 'scheduled' && span(shift).start < now).map(shift => shift.id),
    conflicts: findConflicts(roster.shifts, roster).filter(conflict => conflict.date >= weekStart(date) && conflict.date <= until),
    out: roster.vehicles.filter(v => !v.retired && v.status === 'maintenance').map(({ id, name }) => ({ id, name })),
    inspections: roster.vehicles.filter(v => !v.retired && v.inspectionDue && v.inspectionDue <= addDays(date, 30))
      .map(({ id, name, inspectionDue }) => ({ id, name, due: inspectionDue!, days: daysBetween(date, inspectionDue!) }))
      .sort((a, b) => a.days - b.days),
    mine: me ? live.filter(shift => shift.employeeId === me.id && shift.status !== 'completed' && span(shift).end > now).slice(0, 5).map(view) : [],
    setUp: { crew: roster.crew.length > 0, vehicles: roster.vehicles.length > 0, shifts: live.length > 0 },
  }
}

export function hoursReport(companyId: string, from: string, to: string) {
  const { shifts, crew } = loadRoster(companyId, from, to)
  const inRange = shifts.filter(shift => shift.date >= from && shift.date <= to && shift.status !== 'cancelled')
  const days = daysBetween(from, to) + 1
  const fleet = db.select().from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(asc(vehicles.name)).all()

  const perCrew = crew.map((person) => {
    const own = inRange.filter(shift => shift.employeeId === person.id)
    return {
      id: person.id, name: person.name, role: person.role, shifts: own.length,
      rostered: own.reduce((sum, shift) => sum + shiftHours(shift), 0),
      worked: own.filter(shift => shift.status === 'completed').reduce((sum, shift) => sum + shiftHours(shift), 0),
      nights: own.filter(shift => shift.endTime <= shift.startTime).length,
      weekends: own.filter(shift => [0, 6].includes(new Date(`${shift.date}T00:00:00Z`).getUTCDay())).length,
    }
  }).filter(row => row.shifts > 0).sort((a, b) => b.rostered - a.rostered)

  const perVehicle = fleet.filter(v => !v.retired).map((v) => {
    const booked = inRange.filter(shift => shift.vehicleId === v.id)
    const out = new Set(booked.map(shift => shift.date)).size
    return { id: v.id, name: v.name, daysOut: out, share: out / days, crewHours: booked.reduce((sum, shift) => sum + shiftHours(shift), 0) }
  }).sort((a, b) => b.daysOut - a.daysOut)

  const perDay = Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i)
    const own = inRange.filter(shift => shift.date === date)
    return { date, shifts: own.length, hours: own.reduce((sum, shift) => sum + shiftHours(shift), 0) }
  })
  return { from, to, days, perCrew, perVehicle, perDay }
}
