import { describe, expect, it } from 'vitest'
import { describeChange } from '../app/utils/changes'
import type { Shift } from '../shared/roster'
import { plan } from '../app/county/sample'

const { facts } = plan()
const names = {
  crewById: new Map(facts.crew.map(person => [person.id, person])),
  vehicleById: new Map(facts.vehicles.map(vehicle => [vehicle.id, vehicle])),
}
const [ann, ben] = facts.crew
const [first, second] = facts.vehicles
const shift: Shift = {
  id: 's', version: 1, employeeId: ann!.id, vehicleId: first!.id, date: '2026-12-28',
  startTime: '08:00', endTime: '16:30', status: 'scheduled', notes: null,
}
const change = (fields: Partial<Shift>, from: Partial<Shift> = {}) =>
  describeChange({ action: 'updated', before: { ...shift, ...from }, after: { ...shift, ...from, ...fields } }, names)

describe('what one change did, in words', () => {
  it('says who was rostered and whose shift went', () => {
    expect(describeChange({ action: 'created', before: null, after: shift }, names)).toBe(`rostered ${ann!.name}, 08:00-16:30`)
    expect(describeChange({ action: 'deleted', before: shift, after: null }, names)).toBe(`deleted ${ann!.name}'s shift, 08:00-16:30`)
  })

  it.each<[string, Partial<Shift>, Partial<Shift>, string]>([
    ['another person', { employeeId: ben!.id }, {}, `gave ANN's shift to ${ben!.name}`],
    ['another day', { date: '2026-12-29' }, {}, 'moved ANN\'s shift from Mon 28 Dec to Tue 29 Dec'],
    ['another time', { startTime: '07:00' }, {}, 'changed ANN\'s shift from 08:00-16:30 to 07:00-16:30'],
    ['into the night', { startTime: '20:00', endTime: '04:00' }, {}, 'changed ANN\'s shift from 08:00-16:30 to 20:00-04:00 +1'],
    ['another truck', { vehicleId: second!.id }, {}, `swapped ${first!.name} for ${second!.name} on ANN's shift`],
    ['a truck where there was none', { vehicleId: second!.id }, { vehicleId: null }, `put ${second!.name} on ANN's shift`],
    ['no truck any more', { vehicleId: null }, {}, `took ${first!.name} off ANN's shift`],
    ['cancelled', { status: 'cancelled' }, {}, 'marked ANN\'s shift cancelled'],
    ['a note', { notes: 'gate code 4411' }, {}, 'wrote a note on ANN\'s shift'],
    ['no note any more', { notes: null }, { notes: 'gate code 4411' }, 'removed the note on ANN\'s shift'],
    ['nothing', {}, {}, 'saved ANN\'s shift without changes'],
  ])('%s', (_, fields, from, said) => {
    expect(change(fields, from)).toBe(said.replace('ANN', ann!.name))
  })

  it('names the shift once and joins the rest', () => {
    expect(change({ date: '2026-12-29', startTime: '07:00' }))
      .toBe(`moved ${ann!.name}'s shift from Mon 28 Dec to Tue 29 Dec and changed it from 08:00-16:30 to 07:00-16:30`)
    expect(change({ employeeId: ben!.id, date: '2026-12-29', vehicleId: null }))
      .toBe(`gave ${ann!.name}'s shift to ${ben!.name}, moved it from Mon 28 Dec to Tue 29 Dec and took ${first!.name} off it`)
  })

  it('still makes sense once the person or the truck is gone', () => {
    const nobody = { employeeId: 'gone', vehicleId: 'gone' }
    expect(change({ date: '2026-12-29' }, nobody)).toBe('moved a shift of someone who has left from Mon 28 Dec to Tue 29 Dec')
    expect(change({ vehicleId: first!.id }, nobody)).toBe(`swapped a vehicle that is gone for ${first!.name} on a shift of someone who has left`)
    expect(describeChange({ action: 'created', before: null, after: { ...shift, ...nobody } }, names)).toBe('rostered someone who has left, 08:00-16:30')
  })
})
