import type { Shift } from '#shared/roster'

// what the trucks do all day, going by the shifts on the board

export interface Trip {
  start: number
  end: number
  shifts: { id: string, employeeId: string, start: number, end: number }[]
}
export interface TruckNow {
  // 0 in the yard, 1 at work
  far: number
  // 1 when it has turned around to drive home
  home: number
  at: 'yard' | 'road' | 'work'
  // who is in it, and the shifts that put them there
  crew: string[]
  shifts: string[]
}

// the day on the front page goes from one quiet yard to the next
export const DAY = { from: 5 * 60, to: 24 * 60 } as const
// from the yard to work
const DRIVE = 75
const TURN = 14

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const ease = (t: number) => t * t * (3 - 2 * t)

// shifts of one truck that touch are one trip
export function tripsOf(vehicleId: string, shifts: readonly Shift[], date: string, minutes: (shift: Shift, date: string) => { start: number, end: number }): Trip[] {
  const trips: Trip[] = []
  const own = shifts
    .filter(shift => shift.vehicleId === vehicleId && shift.status !== 'cancelled')
    .map(shift => ({ id: shift.id, employeeId: shift.employeeId, ...minutes(shift, date) }))
    .filter(shift => shift.end > DAY.from && shift.start < DAY.to)
    .sort((a, b) => a.start - b.start)
  for (const shift of own) {
    const trip = trips.at(-1)
    if (trip && shift.start < trip.end) {
      trip.shifts.push(shift)
      trip.end = Math.max(trip.end, shift.end)
    }
    else trips.push({ start: shift.start, end: shift.end, shifts: [shift] })
  }
  return trips
}

export function truckAt(trips: readonly Trip[], minute: number): TruckNow {
  const trip = trips.find(({ start, end }) => minute >= start && minute < end)
  if (!trip) {
    // it turns around in the yard, so that it can drive straight out the next time
    const back = trips.filter(({ end }) => end <= minute).at(-1)
    return { far: 0, home: back ? 1 - ease(clamp((minute - back.end) / TURN)) : 0, at: 'yard', crew: [], shifts: [] }
  }
  const { start, end } = trip
  const here = trip.shifts.filter(shift => minute >= shift.start && minute < shift.end)
  const people = { crew: [...new Set(here.map(shift => shift.employeeId))], shifts: here.map(shift => shift.id) }
  const [gone, left] = [(minute - start) / DRIVE, (end - minute) / DRIVE]
  // somebody with an hour doesn't get far, and turns around halfway through it
  const most = clamp((end - start) / 2 / DRIVE)
  const far = Math.min(gone, left, most)
  const smooth = far * 0.6 + ease(clamp(far)) * 0.4
  const arrived = start + most * DRIVE
  return { far: smooth, home: ease(clamp((minute - arrived) / TURN)), at: far >= 1 ? 'work' : 'road', ...people }
}

export const clock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(Math.floor(minute % 60)).padStart(2, '0')}`
