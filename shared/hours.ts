import type { CrewMember, Shift } from './roster'
import { shiftHours, weekday } from './time'

export interface HoursRow {
  id: string
  name: string
  role: string
  shifts: number
  rostered: number
  worked: number
  nights: number
  weekends: number
}

// cancelled shifts aren't counted, and worked means the shift was marked finished
export function hoursPerPerson(crew: Pick<CrewMember, 'id' | 'name' | 'role'>[], shifts: Shift[]): HoursRow[] {
  const hours = (list: Shift[]) => list.reduce((sum, shift) => sum + shiftHours(shift), 0)
  return crew.map(({ id, name, role }) => {
    const own = shifts.filter(shift => shift.employeeId === id && shift.status !== 'cancelled')
    return {
      id, name, role, shifts: own.length,
      rostered: hours(own),
      worked: hours(own.filter(shift => shift.status === 'completed')),
      nights: own.filter(shift => shift.endTime <= shift.startTime).length,
      weekends: own.filter(shift => [0, 6].includes(weekday(shift.date))).length,
    }
  }).filter(row => row.shifts > 0).sort((a, b) => b.rostered - a.rostered)
}
