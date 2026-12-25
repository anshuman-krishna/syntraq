import type { ConflictKind, CrewMember, FleetVehicle, RosterFacts, Shift } from '#shared/roster'
import { addDays, span } from '#shared/time'

// a made-up tuesday that lives only in the front page. the board, the checks, the hours and the
// history on it are the real ones, and so are the reasons they give

export const DATE = '2026-03-10'

export const CREW: CrewMember[] = [
  { id: 'marcus', name: 'Marcus Oyelaran', role: 'operator', status: 'active' },
  { id: 'priya', name: 'Priya Raman', role: 'operator', status: 'active' },
  { id: 'tom', name: 'Tom Kowalczyk', role: 'operator', status: 'active' },
  { id: 'aisha', name: 'Aisha Farouk', role: 'driver', status: 'active' },
  { id: 'ray', name: 'Ray Castellanos', role: 'driver', status: 'active' },
  { id: 'nadia', name: 'Nadia Haddad', role: 'operator', status: 'active' },
]
// in the order of the roads they take, see routes.ts
export const FLEET: FleetVehicle[] = [
  { id: 'h11', name: 'Hydrovac 11', plate: 'HVX 1183', type: 'hydrovac', status: 'available', seats: 2, inspectionDue: null, retired: false },
  { id: 'h12', name: 'Hydrovac 12', plate: 'HVX 1207', type: 'hydrovac', status: 'available', seats: 1, inspectionDue: null, retired: false },
  { id: 't7', name: 'Truck 7', plate: 'CTR 3078', type: 'truck', status: 'available', seats: 1, inspectionDue: null, retired: false },
]
const RULES = { minRestHours: 10, maxWeekHours: 60 }

const shift = (id: string, employeeId: string, vehicleId: string | null, startTime: string, endTime: string, date = DATE): Shift =>
  ({ id, employeeId, vehicleId, date, startTime, endTime, status: 'scheduled', notes: null, version: 1 })

export const SHIFTS: Shift[] = [
  shift('a', 'marcus', 'h11', '06:00', '14:00'),
  shift('b', 'aisha', 'h11', '06:00', '14:00'),
  shift('c', 'priya', 'h12', '07:00', '15:00'),
  shift('d', 'ray', 't7', '05:30', '13:30'),
  shift('e', 'ray', 'h12', '16:00', '21:00'),
  shift('f', 'tom', 'h11', '15:00', '23:00', addDays(DATE, -1)),
  shift('g', 'tom', 'h11', '15:00', '23:00'),
  // nadia has the day off, after a late one
  shift('h', 'nadia', 'h12', '14:00', '22:00', addDays(DATE, -1)),
]

export interface Plan {
  shifts: Shift[]
  facts: RosterFacts
}
export const plan = (shifts: Shift[] = SHIFTS, facts: Partial<RosterFacts> = {}): Plan =>
  ({ shifts, facts: { crew: CREW, vehicles: FLEET, shopVisits: [], rules: RULES, ...facts } })

const changed = (id: string, change: Partial<Shift>) => SHIFTS.map(one => one.id === id ? { ...one, ...change } : one)

export interface Case {
  kind: ConflictKind
  // as the reader would say it
  what: string
  blocks: boolean
  // a day on which it happens
  day: Plan
}
// all of them happen to the truck at the trench, which is what the reader is looking at
export const CASES: Case[] = [
  { kind: 'crew-overlap', what: 'one person on two shifts at once', blocks: true, day: plan(changed('d', { employeeId: 'marcus' })) },
  { kind: 'vehicle-full', what: 'more people on a truck than it has seats', blocks: true, day: plan(changed('c', { vehicleId: 'h11' })) },
  { kind: 'short-rest', what: 'less rest between shifts than your minimum', blocks: false, day: plan([...SHIFTS, shift('w-1', 'marcus', null, '14:00', '22:00', addDays(DATE, -1))]) },
  {
    kind: 'week-hours', what: 'a week over your hour limit', blocks: false,
    day: plan([...SHIFTS, ...[-1, 1, 2, 3, 4].map(day => shift(`w${day}`, 'marcus', null, '06:00', '17:00', addDays(DATE, day)))]),
  },
  { kind: 'vehicle-in-shop', what: 'a truck that is in the shop that day', blocks: false, day: plan(SHIFTS, { shopVisits: [{ vehicleId: 'h11', date: DATE, type: 'repair', status: 'scheduled' }] }) },
  { kind: 'inspection-overdue', what: 'a truck whose inspection has run out', blocks: false, day: plan(SHIFTS, { vehicles: FLEET.map(one => one.id === 'h11' ? { ...one, inspectionDue: addDays(DATE, -2) } : one) }) },
  { kind: 'crew-inactive', what: 'someone who is marked inactive', blocks: false, day: plan(SHIFTS, { crew: CREW.map(one => one.id === 'aisha' ? { ...one, status: 'inactive' } : one) }) },
]

// a shift starts and ends by the clock here. in the app somebody presses a button for it
export function statusAt(one: Shift, minute: number): Shift['status'] {
  if (one.status === 'cancelled') return one.status
  const base = span({ date: DATE, startTime: '00:00', endTime: '00:01' }).start
  const { start, end } = span(one)
  return minute + base >= end ? 'completed' : minute + base >= start ? 'active' : 'scheduled'
}
