import type { Shift } from '#shared/roster'
import { formatDay } from '#shared/time'

// says what one change did, to follow the name of whoever did it
export function describeChange({ action, before, after }: Pick<RosterChange, 'action' | 'before' | 'after'>, names: BoardNames): string {
  const who = (shift: Shift) => names.crewById.get(shift.employeeId)?.name ?? 'someone who has left'
  const truck = (id: string | null) => id ? names.vehicleById.get(id)?.name ?? 'a vehicle that is gone' : 'no vehicle'
  if (!before) return `rostered ${who(after!)}, ${timeRange(after!)}`
  if (!after || action === 'deleted') return `deleted ${who(before)}'s shift, ${timeRange(before)}`
  const parts: string[] = []
  if (before.employeeId !== after.employeeId) parts.push(`gave ${who(before)}'s shift to ${who(after)}`)
  if (before.date !== after.date) parts.push(`moved it from ${formatDay(before.date)} to ${formatDay(after.date)}`)
  if (before.startTime !== after.startTime || before.endTime !== after.endTime) parts.push(`changed the time from ${timeRange(before)} to ${timeRange(after)}`)
  if (before.vehicleId !== after.vehicleId) parts.push(`swapped ${truck(before.vehicleId)} for ${truck(after.vehicleId)}`)
  if (before.status !== after.status) parts.push(`marked it ${after.status}`)
  if (before.notes !== after.notes) parts.push(after.notes ? 'wrote a note' : 'removed the note')
  const text = parts.join(' and ') || 'saved it without changes'
  return before.employeeId === after.employeeId ? text.replace(/\bit\b/, `${who(after)}'s shift`).replace('changed the time', `changed ${who(after)}'s time`) : text
}
