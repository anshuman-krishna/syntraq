import { describe, expect, it } from 'vitest'
import { hoursCsv, toCsv } from '../app/utils/csv'
import { minutesInDay } from '../app/utils/board'
import { tripsOf, truckAt } from '../app/county/day'
import { CASES, CREW, DATE, plan, SHIFTS, statusAt } from '../app/county/sample'
import { STOPS } from '../app/county/stops'
import { hoursPerPerson } from '../shared/hours'
import { findConflicts } from '../shared/roster'

describe('the day on the front page', () => {
  it('has no problems until somebody makes one', () => {
    const { shifts, facts } = plan()
    expect(findConflicts(shifts, facts)).toEqual([])
  })

  it.each(CASES)('$what: that and nothing else, on the truck the reader is looking at', ({ kind, blocks, day }) => {
    const found = findConflicts(day.shifts, day.facts)
    expect(new Set(found.map(conflict => conflict.kind))).toEqual(new Set([kind]))
    expect(found[0]!.level).toBe(blocks ? 'block' : 'warn')
    const { minute } = STOPS.find(stop => stop.minute === 530)!
    const aboard = truckAt(tripsOf('h11', day.shifts, DATE, minutesInDay), minute).shifts
    expect(found.some(conflict => conflict.shiftIds.some(id => aboard.includes(id)))).toBe(true)
  })

  it('leaves nadia with less than ten hours if she starts at seven, and enough if she starts at eight', () => {
    const given = (startTime: string, endTime: string) => {
      const { shifts, facts } = plan(SHIFTS.map(shift => shift.id === 'c' ? { ...shift, employeeId: 'nadia', startTime, endTime } : shift))
      return findConflicts(shifts, facts).map(({ kind }) => kind)
    }
    expect(given('07:00', '15:00')).toEqual(['short-rest'])
    expect(given('08:00', '16:00')).toEqual([])
  })

  it('goes by the clock', () => {
    const shift = SHIFTS.find(({ id }) => id === 'a')!
    expect([359, 360, 839, 840].map(minute => statusAt(shift, minute))).toEqual(['scheduled', 'active', 'active', 'completed'])
    // the night before is over
    expect(statusAt(SHIFTS.find(({ id }) => id === 'f')!, 300)).toBe('completed')
    expect(statusAt({ ...shift, status: 'cancelled' }, 400)).toBe('cancelled')
  })
})

describe('hours', () => {
  it('adds up what was rostered and what was worked, and leaves out what was cancelled', () => {
    const shift = SHIFTS.find(({ id }) => id === 'd')!
    const rows = hoursPerPerson(CREW, [
      { ...shift, status: 'completed' },
      { ...shift, id: 'night', startTime: '22:00', endTime: '06:00', date: '2026-03-14' },
      { ...shift, id: 'off', status: 'cancelled' },
      { ...shift, id: 'other', employeeId: 'priya', startTime: '08:00', endTime: '08:30' },
    ])
    expect(rows).toEqual([
      { id: 'ray', name: 'Ray Castellanos', role: 'driver', shifts: 2, rostered: 16, worked: 8, nights: 1, weekends: 1 },
      { id: 'priya', name: 'Priya Raman', role: 'operator', shifts: 1, rostered: 0.5, worked: 0, nights: 0, weekends: 0 },
    ])
  })

  it('writes a csv that a spreadsheet reads and doesn\'t run', () => {
    expect(toCsv([['a', 1], ['say "hi", twice', -2.5]])).toBe('"a",1\r\n"say ""hi"", twice",-2.5')
    for (const name of ['=HYPERLINK("http://x")', '+1', '-1', '@sum']) expect(toCsv([[name]])).toMatch(/^"'/)
    expect(hoursCsv([{ name: 'Ray', role: 'driver', shifts: 2, rostered: 16, worked: 8, nights: 1, weekends: 0 }]).split('\r\n')).toEqual([
      '"name","role","shifts","rostered","worked","nights","weekend days"', '"Ray","driver",2,16,8,1,0',
    ])
  })
})
