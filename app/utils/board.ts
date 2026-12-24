import type { CrewMember, FleetVehicle, Shift } from '#shared/roster'
import { addDays, dayNumber, fromMinutes, span } from '#shared/time'

export type RowsBy = 'crew' | 'vehicles'

export interface BoardRow {
  // null is the row for shifts without a vehicle
  id: string | null
  label: string
  detail: string
}

export interface BoardNames {
  crewById: Map<string, CrewMember>
  vehicleById: Map<string, FleetVehicle>
}

export const rowOf = (shift: Shift, by: RowsBy) => by === 'crew' ? shift.employeeId : shift.vehicleId

export function toRow(by: RowsBy, id: string | null): Partial<Pick<Shift, 'employeeId' | 'vehicleId'>> {
  if (by === 'vehicles') return { vehicleId: id }
  return id ? { employeeId: id } : {}
}

export const timeRange = (shift: Pick<Shift, 'startTime' | 'endTime'>) =>
  `${shift.startTime}\u2013${shift.endTime}${shift.endTime <= shift.startTime ? ' +1' : ''}`

// what a shift says besides its time: whoever or whatever the row doesn't already tell you
export function shiftCaption(shift: Shift, by: RowsBy, names: BoardNames): string {
  if (by === 'vehicles') return names.crewById.get(shift.employeeId)?.name ?? ''
  return shift.vehicleId ? names.vehicleById.get(shift.vehicleId)?.name ?? '' : ''
}

export function describeShift(shift: Shift, names: BoardNames, problems: string[] = []): string {
  const vehicle = shift.vehicleId && names.vehicleById.get(shift.vehicleId)?.name
  return [
    names.crewById.get(shift.employeeId)?.name, `${shift.date}, ${shift.startTime} to ${shift.endTime}`, vehicle, shift.status, ...problems,
  ].filter(Boolean).join('. ')
}

// a time given in minutes from midnight of `date`, which may fall on another day
export function atMinutes(date: string, start: number, end: number): Pick<Shift, 'date' | 'startTime' | 'endTime'> {
  return { date: addDays(date, Math.floor(start / 1440)), startTime: fromMinutes(start), endTime: fromMinutes(end) }
}

export function minutesInDay(shift: Shift, date: string): { start: number, end: number } {
  const base = dayNumber(date) * 1440
  const { start, end } = span(shift)
  return { start: start - base, end: end - base }
}

// puts overlapping bars on separate lines
export function lanes(items: { id: string, start: number, end: number }[]): { lane: Map<string, number>, count: number } {
  const ends: number[] = []
  const lane = new Map<string, number>()
  for (const item of [...items].sort((a, b) => a.start - b.start || a.end - b.end)) {
    let index = ends.findIndex(end => end <= item.start)
    if (index === -1) index = ends.length
    ends[index] = item.end
    lane.set(item.id, index)
  }
  return { lane, count: Math.max(1, ends.length) }
}
