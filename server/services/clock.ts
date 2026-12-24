import { and, eq, ne } from 'drizzle-orm'
import { db } from '../db/client'
import { shifts, vehicles } from '../db/schema'
import { fail } from '../utils/fail'
import type { SessionUser } from '../utils/session'
import { can } from '../../shared/access'
import { canStart } from '../../shared/roster'
import { minutesNowIn, span } from '../../shared/time'
import { emit } from './events'
import { broadcast } from './live'
import { crewIdsOf, findShift, updateShift } from './roster'

// starting and finishing a shift is the one roster change crew can make for themselves
export function clock(user: SessionUser, shiftId: string, action: 'start' | 'finish') {
  const shift = findShift(user.companyId, shiftId) ?? fail(404, 'that shift was deleted')
  if (!can(user.role, 'roster:edit') && !crewIdsOf(user).includes(shift.employeeId)) fail(403, 'that isn\'t your shift')
  if (shift.status !== (action === 'start' ? 'scheduled' : 'active')) {
    fail(409, action === 'start' ? `that shift is already ${shift.status}` : 'that shift hasn\'t been started')
  }
  const now = minutesNowIn(user.timezone)
  if (action === 'start' && !canStart(shift, now)) {
    fail(409, now < span(shift).start ? 'a shift can be started from two hours before it begins' : 'that shift is already over')
  }
  const result = updateShift(user, shiftId, shift.version, { status: action === 'start' ? 'active' : 'completed' })
  if (shift.vehicleId) setVehicleFromShift(user.companyId, shift.vehicleId, action, shiftId)
  return result
}

function setVehicleFromShift(companyId: string, vehicleId: string, action: 'start' | 'finish', shiftId: string) {
  if (action === 'finish') {
    const others = db.select({ id: shifts.id }).from(shifts)
      .where(and(eq(shifts.companyId, companyId), eq(shifts.vehicleId, vehicleId), eq(shifts.status, 'active'), ne(shifts.id, shiftId))).get()
    if (others) return
  }
  const vehicle = db.select().from(vehicles).where(eq(vehicles.id, vehicleId)).get()!
  const status = action === 'start' ? 'on-route' : 'available'
  if (vehicle.status === status || vehicle.status === 'maintenance') return
  db.update(vehicles).set({ status }).where(eq(vehicles.id, vehicleId)).run()
  broadcast(companyId, { type: 'changed', topic: 'fleet', by: null })
  emit(companyId, 'vehicle.status_changed', { id: vehicleId, name: vehicle.name, from: vehicle.status, to: status })
}
