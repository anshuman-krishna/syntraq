import type { Shift } from '#shared/roster'
import { formatDay } from '#shared/time'
import { timeRange, type BoardNames } from './board'

export interface ShiftChange {
  action: 'created' | 'updated' | 'deleted'
  before: Shift | null
  after: Shift | null
}

// says what one change did, to follow the name of whoever did it
export function describeChange({ action, before, after }: ShiftChange, names: BoardNames): string {
  const person = (shift: Shift) => names.crewById.get(shift.employeeId)?.name
  const who = (shift: Shift) => person(shift) ?? 'someone who has left'
  const shiftOf = (shift: Shift) => person(shift) ? `${person(shift)}'s shift` : 'a shift of someone who has left'
  const truck = (id: string) => names.vehicleById.get(id)?.name ?? 'a vehicle that is gone'
  if (!before) return `rostered ${who(after!)}, ${timeRange(after!)}`
  if (!after || action === 'deleted') return `deleted ${shiftOf(before)}, ${timeRange(before)}`

  const parts: string[] = []
  // the first thing said names the shift, and the rest is about "it"
  const it = () => parts.length ? 'it' : shiftOf(after)
  if (before.employeeId !== after.employeeId) parts.push(`gave ${shiftOf(before)} to ${who(after)}`)
  if (before.date !== after.date) parts.push(`moved ${it()} from ${formatDay(before.date)} to ${formatDay(after.date)}`)
  if (timeRange(before) !== timeRange(after)) parts.push(`changed ${it()} from ${timeRange(before)} to ${timeRange(after)}`)
  if (before.vehicleId !== after.vehicleId) {
    if (!before.vehicleId) parts.push(`put ${truck(after.vehicleId!)} on ${it()}`)
    else if (!after.vehicleId) parts.push(`took ${truck(before.vehicleId)} off ${it()}`)
    else parts.push(`swapped ${truck(before.vehicleId)} for ${truck(after.vehicleId)} on ${it()}`)
  }
  if (before.status !== after.status) parts.push(`marked ${it()} ${after.status}`)
  if (before.notes !== after.notes) parts.push(`${after.notes ? 'wrote a note on' : 'removed the note on'} ${it()}`)
  if (!parts.length) return `saved ${it()} without changes`
  return [parts.slice(0, -1).join(', '), parts.at(-1)].filter(Boolean).join(' and ')
}
