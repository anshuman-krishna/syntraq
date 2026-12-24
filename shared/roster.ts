import { addDays, formatDay, formatHours, shiftHours, span, weekStart } from './time'

export const SHIFT_STATUSES = ['scheduled', 'active', 'completed', 'cancelled'] as const
export const CREW_ROLES = ['driver', 'operator', 'mechanic', 'supervisor'] as const
export const VEHICLE_TYPES = ['truck', 'hydrovac', 'service'] as const

export type ShiftStatus = typeof SHIFT_STATUSES[number]
export type CrewRole = typeof CREW_ROLES[number]
export type VehicleType = typeof VEHICLE_TYPES[number]

export interface Shift {
  id: string
  employeeId: string
  vehicleId: string | null
  date: string
  startTime: string
  endTime: string
  status: ShiftStatus
  notes: string | null
  version: number
}

export interface CrewMember {
  id: string
  name: string
  role: CrewRole
  status: 'active' | 'inactive'
}

export interface FleetVehicle {
  id: string
  name: string
  plate: string
  type: VehicleType
  status: 'available' | 'on-route' | 'maintenance'
  seats: number
  inspectionDue: string | null
  retired: boolean
}

export interface ShopVisit {
  vehicleId: string
  date: string
  type: 'service' | 'inspection' | 'repair'
  status: 'scheduled' | 'in-progress' | 'completed'
}

export interface RosterRules {
  minRestHours: number
  maxWeekHours: number
}

export interface RosterFacts {
  crew: CrewMember[]
  vehicles: FleetVehicle[]
  shopVisits: ShopVisit[]
  rules: RosterRules
}

export type ConflictKind =
  | 'crew-overlap'
  | 'vehicle-full'
  | 'short-rest'
  | 'week-hours'
  | 'vehicle-in-shop'
  | 'inspection-overdue'
  | 'crew-inactive'

export interface Conflict {
  // a blocking conflict can't be saved; a warning can
  level: 'block' | 'warn'
  kind: ConflictKind
  date: string
  shiftIds: string[]
  message: string
}

const times = (shift: Shift) => `${shift.startTime} to ${shift.endTime}`

function groupBy<T>(items: T[], key: (item: T) => string | null): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    if (k === null) continue
    const group = groups.get(k)
    if (group) group.push(item)
    else groups.set(k, [item])
  }
  return groups
}

// both the board and the server run this. `shifts` should reach a day past each end of
// the range you care about, and cover whole weeks, or rest and weekly hours come up short.
export function findConflicts(shifts: Shift[], facts: RosterFacts): Conflict[] {
  const found: Conflict[] = []
  const live = shifts
    .filter(shift => shift.status !== 'cancelled')
    .map(shift => ({ shift, ...span(shift) }))
    .sort((a, b) => a.start - b.start || a.end - b.end)

  const crewById = new Map(facts.crew.map(person => [person.id, person]))
  for (const [employeeId, own] of groupBy(live, item => item.shift.employeeId)) {
    const person = crewById.get(employeeId)
    const name = person?.name ?? 'someone no longer on the crew'

    if (person?.status === 'inactive') {
      for (const { shift } of own) {
        if (shift.status !== 'scheduled') continue
        found.push({
          level: 'warn', kind: 'crew-inactive', date: shift.date, shiftIds: [shift.id],
          message: `${name} is marked inactive but is rostered on ${formatDay(shift.date)}`,
        })
      }
    }

    own.forEach((current, index) => {
      for (const later of own.slice(index + 1)) {
        if (later.start >= current.end) break
        found.push({
          level: 'block', kind: 'crew-overlap', date: later.shift.date, shiftIds: [current.shift.id, later.shift.id],
          message: `${name} has two shifts at once on ${formatDay(later.shift.date)}: ${times(current.shift)} and ${times(later.shift)}`,
        })
      }
      const next = own[index + 1]
      if (!next || next.start < current.end) return
      const rest = (next.start - current.end) / 60
      // a split shift on the same date is a choice, not a missed rest
      if (rest >= facts.rules.minRestHours || next.shift.date === current.shift.date) return
      found.push({
        level: 'warn', kind: 'short-rest', date: next.shift.date, shiftIds: [current.shift.id, next.shift.id],
        message: `${name} gets ${formatHours(rest)} off before ${formatDay(next.shift.date)} at ${next.shift.startTime}, under the ${facts.rules.minRestHours} h minimum`,
      })
    })

    for (const [week, inWeek] of groupBy(own, item => weekStart(item.shift.date))) {
      const hours = inWeek.reduce((sum, item) => sum + shiftHours(item.shift), 0)
      if (hours <= facts.rules.maxWeekHours) continue
      found.push({
        level: 'warn', kind: 'week-hours', date: week, shiftIds: inWeek.map(item => item.shift.id),
        message: `${name} is on ${formatHours(hours)} in the week of ${formatDay(week)}, over the ${facts.rules.maxWeekHours} h limit`,
      })
    }
  }

  const vehicleById = new Map(facts.vehicles.map(vehicle => [vehicle.id, vehicle]))
  for (const [vehicleId, booked] of groupBy(live, item => item.shift.vehicleId)) {
    const vehicle = vehicleById.get(vehicleId)
    if (!vehicle) continue

    booked.forEach((current, index) => {
      // of several that start at the same minute, the last sees everyone who is aboard
      if (booked[index + 1]?.start === current.start) return
      const aboard = booked.slice(0, index + 1).filter(other => other.end > current.start)
      const people = new Set(aboard.map(item => item.shift.employeeId)).size
      if (people <= vehicle.seats) return
      found.push({
        level: 'block', kind: 'vehicle-full', date: current.shift.date, shiftIds: aboard.map(item => item.shift.id),
        message: vehicle.seats === 1
          ? `${vehicle.name} is booked ${people === 2 ? 'twice' : `${people} times`} on ${formatDay(current.shift.date)} from ${current.shift.startTime}`
          : `${vehicle.name} seats ${vehicle.seats} and has ${people} on it on ${formatDay(current.shift.date)} from ${current.shift.startTime}`,
      })
    })

    const visits = facts.shopVisits.filter(visit => visit.vehicleId === vehicleId && visit.status !== 'completed')
    for (const { shift } of booked) {
      if (shift.status !== 'scheduled') continue
      const visit = visits.find(v => v.date === shift.date)
      if (visit) {
        found.push({
          level: 'warn', kind: 'vehicle-in-shop', date: shift.date, shiftIds: [shift.id],
          message: `${vehicle.name} is in the shop for ${visit.type === 'inspection' ? 'an inspection' : visit.type === 'service' ? 'a service' : 'a repair'} on ${formatDay(shift.date)}`,
        })
      }
      if (vehicle.inspectionDue && vehicle.inspectionDue < shift.date) {
        found.push({
          level: 'warn', kind: 'inspection-overdue', date: shift.date, shiftIds: [shift.id],
          message: `${vehicle.name} is out on ${formatDay(shift.date)} but its inspection ran out on ${formatDay(vehicle.inspectionDue)}`,
        })
      }
    }
  }

  return found.sort((a, b) =>
    (a.level === b.level ? 0 : a.level === 'block' ? -1 : 1) || a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind))
}

// conflicts that `shift` would be part of if it were saved over whatever is on the roster now
export function conflictsFor(shift: Shift, shifts: Shift[], facts: RosterFacts): Conflict[] {
  return findConflicts([...shifts.filter(other => other.id !== shift.id), shift], facts)
    .filter(conflict => conflict.shiftIds.includes(shift.id))
}

// the ones that touch a shift of any of these people
export function conflictsOf(crewIds: string[], conflicts: Conflict[], shifts: Shift[]): Conflict[] {
  const own = new Set(shifts.filter(shift => crewIds.includes(shift.employeeId)).map(shift => shift.id))
  return conflicts.filter(conflict => conflict.shiftIds.some(id => own.has(id)))
}

// how long before a shift begins someone can clock in, in minutes
export const START_EARLY = 120

// `now` is minutesNowIn() the company's timezone
export function canStart(shift: Pick<Shift, 'date' | 'startTime' | 'endTime'>, now: number): boolean {
  const { start, end } = span(shift)
  return now >= start - START_EARLY && now < end
}

// the dates that have to be loaded to judge a change on `date`
export function conflictWindow(from: string, to = from): { from: string, to: string } {
  return { from: addDays(weekStart(from), -1), to: addDays(weekStart(to), 7) }
}
