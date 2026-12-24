import { describe, expect, it } from 'vitest'
import { ownPath } from '../app/utils/ownPath'
import { matches } from '../server/services/automations'
import { fromBase32, toBase32, totp } from '../server/services/mfa'
import { csvCell } from '../server/services/exports'
import { seal, unseal } from '../server/utils/crypto'
import { networkOf } from '../server/utils/limit'
import { isPublicAddress } from '../server/utils/outbound'
import { oauthProblem } from '../shared/oauth'
import { canStart, conflictWindow, findConflicts, type RosterFacts, type Shift } from '../shared/roster'
import { addDays, dayNumber, shiftHours, span, weekStart } from '../shared/time'

const facts: RosterFacts = {
  crew: [{ id: 'ana', name: 'Ana', role: 'driver', status: 'active' }, { id: 'ben', name: 'Ben', role: 'driver', status: 'active' }, { id: 'gone', name: 'Gus', role: 'driver', status: 'inactive' }],
  vehicles: [{ id: 'v1', name: 'Hydrovac', plate: '', type: 'hydrovac', status: 'available', seats: 2, inspectionDue: '2026-06-03', retired: false }],
  shopVisits: [], rules: { minRestHours: 10, maxWeekHours: 40 },
}
let next = 0
const shift = (employeeId: string, date: string, startTime: string, endTime: string, extra: Partial<Shift> = {}): Shift =>
  ({ id: `s${next++}`, employeeId, date, startTime, endTime, vehicleId: null, status: 'scheduled', notes: null, version: 1, ...extra })
const kinds = (...shifts: Shift[]) => findConflicts(shifts, facts).map(conflict => conflict.kind)

describe('time', () => {
  it('counts past midnight and across years', () => {
    expect(shiftHours({ date: '2026-06-01', startTime: '22:00', endTime: '06:00' })).toBe(8)
    expect(span({ date: '2026-12-31', startTime: '22:00', endTime: '06:00' }).end).toBeGreaterThan(span({ date: '2027-01-01', startTime: '05:00', endTime: '06:00' }).start)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect([weekStart('2026-06-01'), weekStart('2026-06-07'), weekStart('2026-06-08')]).toEqual(['2026-06-01', '2026-06-01', '2026-06-08'])
  })
})

describe('conflicts', () => {
  it('finds nothing in a clean week, or between shifts that touch', () => {
    expect(kinds(shift('ana', '2026-06-01', '08:00', '16:00'), shift('ana', '2026-06-01', '16:00', '18:00'), shift('ben', '2026-06-01', '08:00', '16:00'))).toEqual([])
  })

  it('finds each pair when three overlap', () => {
    expect(kinds(shift('ana', '2026-06-01', '06:00', '18:00'), shift('ana', '2026-06-01', '08:00', '09:00'), shift('ana', '2026-06-01', '17:00', '20:00'))).toEqual(['crew-overlap', 'crew-overlap'])
  })

  it('leaves cancelled shifts out of everything', () => {
    expect(kinds(shift('ana', '2026-06-01', '08:00', '16:00'), shift('ana', '2026-06-01', '08:00', '16:00', { status: 'cancelled' }))).toEqual([])
  })

  it('measures rest from the end of the night, not the date', () => {
    expect(kinds(shift('ana', '2026-06-01', '18:00', '04:00'), shift('ana', '2026-06-02', '13:59', '15:00'))).toEqual(['short-rest'])
    expect(kinds(shift('ana', '2026-06-01', '18:00', '04:00'), shift('ana', '2026-06-02', '14:00', '15:00'))).toEqual([])
  })

  it('adds up hours by monday week', () => {
    const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05']
    const week = days.map(date => shift('ana', date, '08:00', '16:00'))
    expect(kinds(...week)).toEqual([])
    expect(kinds(...week, shift('ana', '2026-06-07', '08:00', '08:15'))).toEqual(['week-hours'])
    expect(kinds(...week, shift('ana', '2026-06-08', '08:00', '16:00'))).toEqual([])
  })

  it('counts who is aboard at each moment, not over the day', () => {
    const on = { vehicleId: 'v1' }
    const early = shift('ana', '2026-06-01', '06:00', '12:00', on)
    const late = shift('ben', '2026-06-01', '12:00', '18:00', on)
    expect(kinds(early, late, shift('x', '2026-06-01', '08:00', '16:00', on))).toEqual([])
    expect(kinds(early, late, shift('x', '2026-06-01', '08:00', '16:00', on), shift('y', '2026-06-01', '11:00', '13:00', on))).toContain('vehicle-full')
  })

  it('says once how many start on a vehicle at the same minute', () => {
    const one: RosterFacts = { ...facts, vehicles: [{ ...facts.vehicles[0]!, seats: 1 }] }
    const from = (who: string, start: string) => shift(who, '2026-06-01', start, '16:00', { vehicleId: 'v1' })
    const said = (...shifts: Shift[]) => findConflicts(shifts, one).map(conflict => conflict.message)
    const [a, b, c] = [from('ana', '08:00'), from('ben', '08:00'), from('x', '08:00')]
    expect(said(a, b)).toEqual(['Hydrovac is booked twice on Mon 1 Jun from 08:00'])
    expect(said(a, b, c)).toEqual(['Hydrovac is booked 3 times on Mon 1 Jun from 08:00'])
    expect(findConflicts([a, b, c], one)[0]!.shiftIds).toEqual([a.id, b.id, c.id])
    expect(said(a, b, from('x', '09:00'))).toEqual(['Hydrovac is booked twice on Mon 1 Jun from 08:00', 'Hydrovac is booked 3 times on Mon 1 Jun from 09:00'])
  })

  it('warns about inspections that will have run out, and people who left', () => {
    expect(kinds(shift('ana', '2026-06-03', '08:00', '16:00', { vehicleId: 'v1' }))).toEqual([])
    expect(kinds(shift('ana', '2026-06-04', '08:00', '16:00', { vehicleId: 'v1' }))).toEqual(['inspection-overdue'])
    expect(kinds(shift('gone', '2026-06-04', '08:00', '16:00'))).toEqual(['crew-inactive'])
    expect(kinds(shift('gone', '2026-06-04', '08:00', '16:00', { status: 'completed' }))).toEqual([])
  })

  it('looks at whole weeks plus the night before', () => {
    expect(conflictWindow('2026-06-03')).toEqual({ from: '2026-05-31', to: '2026-06-08' })
  })
})

describe('totp', () => {
  // from rfc 6238 appendix b, last six digits
  it.each([[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']])('matches the rfc at %i seconds', (time, expected) => {
    expect(totp(Buffer.from('12345678901234567890'), Math.floor(time / 30))).toBe(expected)
  })

  it('reads back the base32 it writes', () => {
    const bytes = Buffer.from([0x0a, 0xff, 0x10, 0x20, 0xde, 0xad, 0xbe, 0xef])
    expect(fromBase32(toBase32(bytes))).toEqual(bytes)
    expect(toBase32(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
  })
})

it('opens a shift two hours before it begins and closes it when it ends, across midnight', () => {
  const night = shift('ana', '2026-06-01', '22:00', '06:00')
  const at = (date: string, hours: number) => canStart(night, dayNumber(date) * 1440 + hours * 60)
  expect([at('2026-06-01', 19.9), at('2026-06-01', 20), at('2026-06-02', 5.9), at('2026-06-02', 6)]).toEqual([false, true, true, false])
})

describe('outbound addresses', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'not-an-ip',
  ])('blocks %s', address => expect(isPublicAddress(address)).toBe(false))

  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', address => expect(isPublicAddress(address)).toBe(true))
})

it.each([
  ['203.0.113.9', '203.0.113.9'], ['::ffff:203.0.113.9', '203.0.113.9'], ['::1', '0:0:0:0::/64'], ['2600:1f18:0022::5', '2600:1f18:22:0::/64'],
  ['2600:1f18:22:aa00:1:2:3:4', '2600:1f18:22:aa00::/64'], ['2600::aa00:1:2:3:4', '2600:0:0:aa00::/64'], ['unknown', 'unknown'],
])('puts %s under %s when counting requests', (address, network) => expect(networkOf(address)).toBe(network))

describe('what a link can do to the sign-in page', () => {
  it('picks a sentence, but never brings one', () => {
    expect(oauthProblem('taken')).toContain('already an account for that address')
    for (const made of ['your account is locked, call 555 0100', 'Taken', 'constructor', '__proto__', 'toString', '', null, undefined, ['taken'], { taken: 1 }]) {
      expect(oauthProblem(made)).toBe('that sign-in didn\'t work. try again')
    }
  })

  it.each(['/fleet', '/roster?rows=vehicles', '/%2F/evil.example', '/a//b#c'])('goes on to %j', path => expect(ownPath(path)).toBe(path))

  it.each(['//evil.example', '/\\evil.example', '/\t/evil.example', '/\n\\evil.example', 'https://evil.example', 'javascript:alert(1)', 'fleet', '//', '', null, ['/fleet']])(
    'stays here rather than go to %j', path => expect(ownPath(path)).toBeNull())
})

describe('secrets at rest', () => {
  it('come back the same, differ each time, and can\'t be altered', () => {
    const sealed = seal('JBSWY3DPEHPK3PXP')
    expect(unseal(sealed)).toBe('JBSWY3DPEHPK3PXP')
    expect(seal('JBSWY3DPEHPK3PXP')).not.toBe(sealed)
    expect(() => unseal(`${sealed.slice(0, -2)}AA`)).toThrow()
    expect(unseal('PLAINFROMV1')).toBe('PLAINFROMV1')
  })
})

it('compares rule conditions the way people write them', () => {
  const data = { status: 'cancelled', failed: 2, vehicleId: null }
  expect(matches([], data)).toBe(true)
  expect(matches([{ field: 'status', operator: 'equals', value: 'Cancelled' }, { field: 'failed', operator: 'greater_than', value: 1 }], data)).toBe(true)
  expect(matches([{ field: 'failed', operator: 'less_than', value: 2 }], data)).toBe(false)
  expect(matches([{ field: 'vehicleId', operator: 'equals', value: 'null' }], data)).toBe(false)
  expect(matches([{ field: 'missing', operator: 'contains', value: 'x' }], data)).toBe(false)
})

it.each([['=1+1', '\'=1+1'], ['-2', '\'-2'], ['@x', '\'@x'], ['+cmd|x', '\'+cmd|x'], ['+1 555 0100', '+1 555 0100'], ['a,b', '"a,b"'], ['say "hi"', '"say ""hi"""'], [-2, '-2'], [null, '']])(
  'writes %j to a csv cell as %s', (value, expected) => expect(csvCell(value)).toBe(expected))
