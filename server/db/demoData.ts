import { randomBytes } from 'node:crypto'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import type { CrewRole, Shift, ShiftStatus, VehicleType } from '../../shared/roster'
import { addDays, minutesNowIn, span, todayIn, weekStart } from '../../shared/time'
import * as schema from './schema'

// a small hydrovac outfit with three weeks of shifts around today. nothing here is
// random, so the same day always gives the same roster. five problems are planted in it
// for the conflict checks to find: see PLANTED.

const id = () => randomBytes(12).toString('hex')

const CREW: [name: string, role: CrewRole, phone: string, hired: string][] = [
  ['Marcus Oyelaran', 'operator', '555-0101', '2019-04-08'],
  ['Priya Raman', 'operator', '555-0102', '2020-02-17'],
  ['Tom Kowalczyk', 'operator', '555-0103', '2016-09-12'],
  ['Aisha Farouk', 'driver', '555-0104', '2021-06-01'],
  ['Luc Desjardins', 'driver', '555-0105', '2018-03-19'],
  ['Ray Castellanos', 'driver', '555-0106', '2022-08-22'],
  ['Jo Haverkamp', 'driver', '555-0107', '2023-01-09'],
  ['Sam Tremblay', 'driver', '555-0108', '2024-05-13'],
  ['Wes Okafor', 'mechanic', '555-0109', '2017-11-06'],
  ['Ellie Byrne', 'mechanic', '555-0110', '2023-10-02'],
  ['Hana Sato', 'supervisor', '555-0111', '2015-05-25'],
]

const VEHICLES: [name: string, plate: string, type: VehicleType, seats: number, mileage: number, inspectionInDays: number][] = [
  ['Hydrovac 11', 'HVX 1183', 'hydrovac', 2, 184_220, 141],
  ['Hydrovac 12', 'HVX 1207', 'hydrovac', 2, 97_610, 212],
  ['Truck 3', 'CTR 3041', 'truck', 1, 312_480, 18],
  ['Truck 5', 'CTR 3055', 'truck', 1, 268_905, 96],
  ['Truck 7', 'CTR 3078', 'truck', 1, 143_770, 260],
  ['Service 1', 'SVC 6012', 'service', 1, 88_140, 74],
  ['Service 2', 'SVC 6020', 'service', 1, 121_330, -1],
]

// [crew, vehicle, weekdays counted from monday, start, end]
const WEEKLY: [string, string | null, number[], string, string][] = [
  ['Marcus Oyelaran', 'Hydrovac 11', [0, 1, 2, 3, 4], '06:00', '14:00'],
  ['Aisha Farouk', 'Hydrovac 11', [0, 1, 2, 3, 4], '06:00', '14:00'],
  ['Priya Raman', 'Hydrovac 12', [0, 1, 2, 3, 4], '07:00', '17:00'],
  ['Luc Desjardins', 'Hydrovac 12', [0, 1, 3, 4], '07:00', '17:00'],
  ['Tom Kowalczyk', 'Hydrovac 11', [0, 1, 2, 3], '18:00', '04:00'],
  ['Ray Castellanos', 'Truck 7', [0, 1, 2, 3, 4], '05:30', '15:30'],
  ['Jo Haverkamp', 'Truck 3', [1, 2, 3, 4, 5], '08:00', '16:30'],
  ['Sam Tremblay', 'Truck 5', [0, 2, 3, 5, 6], '09:00', '19:00'],
  ['Wes Okafor', 'Service 1', [0, 1, 2, 3, 4], '07:00', '15:00'],
  ['Ellie Byrne', null, [2, 3, 4, 5], '12:00', '20:00'],
  ['Hana Sato', null, [0, 1, 2, 3, 4], '07:30', '16:00'],
]

const NOTES: Record<string, string> = {
  'Priya Raman 1': 'daylighting for the gas crossing on 14th. locates are done',
  'Tom Kowalczyk 2': 'night work permit is in the binder',
  'Jo Haverkamp 3': 'two loads to the north pit, then back for the vac boxes',
}

export const PLANTED = ['crew-overlap', 'inspection-overdue', 'short-rest', 'vehicle-in-shop', 'week-hours'] as const

interface Options {
  timezone: string
  now: Date
  expiresAt: Date | null
  email: (person: string) => string
  passwordHash: string | null
}

export function seedCompany(db: BetterSQLite3Database<typeof schema>, options: Options) {
  const today = todayIn(options.timezone, options.now)
  const nowMinutes = minutesNowIn(options.timezone, options.now)
  const hoursAgo = (hours: number) => new Date(options.now.getTime() - hours * 3_600_000)
  const companyId = id()

  return db.transaction((tx) => {
    tx.insert(schema.companies).values({
      id: companyId, name: 'Harrow Creek Hydrovac', timezone: options.timezone, demoExpiresAt: options.expiresAt, createdAt: hoursAgo(24 * 400),
    }).run()
    tx.insert(schema.subscriptions).values({ id: id(), companyId, planId: 'pln-002', status: 'active' }).run()

    const person = (name: string, role: 'admin' | 'manager' | 'operator', local: string) => ({
      id: id(), companyId, name, role, email: options.email(local), passwordHash: options.passwordHash, createdAt: hoursAgo(24 * 400),
    })
    const dana = person('Dana Whitlock', 'admin', 'dana')
    const hana = person('Hana Sato', 'manager', 'hana')
    const marcus = person('Marcus Oyelaran', 'operator', 'marcus')
    tx.insert(schema.users).values([dana, hana, marcus]).run()

    const accounts: Record<string, string> = { 'Hana Sato': hana.email, 'Marcus Oyelaran': marcus.email }
    const crew = new Map(CREW.map(([name]) => [name, id()]))
    tx.insert(schema.employees).values(CREW.map(([name, role, phone, hireDate]) => ({
      id: crew.get(name)!, companyId, name, role, phone, hireDate,
      email: accounts[name] ?? `${name.split(' ')[0]!.toLowerCase()}@harrowcreek.example`, status: 'active' as const,
    }))).run()

    const vehicle = new Map(VEHICLES.map(([name]) => [name, id()]))
    const shifts: Shift[] = []
    const add = (name: string, vehicleName: string | null, date: string, startTime: string, endTime: string, notes: string | null = null) => {
      const time = span({ date, startTime, endTime })
      const status: ShiftStatus = time.end <= nowMinutes ? 'completed' : time.start <= nowMinutes ? 'active' : 'scheduled'
      const shift: Shift = {
        id: id(), employeeId: crew.get(name)!, vehicleId: vehicleName && vehicle.get(vehicleName)!, date, startTime, endTime, status, notes, version: 1,
      }
      shifts.push(shift)
      return shift
    }

    const thisWeek = weekStart(today)
    for (const offset of [-7, 0, 7]) {
      const monday = addDays(thisWeek, offset)
      for (const [name, vehicleName, days, start, end] of WEEKLY) {
        for (const day of days) add(name, vehicleName, addDays(monday, day), start, end, offset === 0 ? NOTES[`${name} ${day}`] ?? null : null)
      }
    }

    // the planted problems all sit in next week, where there is still time to fix them
    const next = addDays(thisWeek, 7)
    const overlap = add('Marcus Oyelaran', 'Truck 5', addDays(next, 1), '12:00', '20:00', 'extra load for the lagoon job')
    add('Priya Raman', 'Hydrovac 12', addDays(next, 5), '07:00', '19:00')
    add('Tom Kowalczyk', 'Service 2', addDays(next, 4), '10:00', '14:00', 'parts run')
    tx.insert(schema.vehicles).values(VEHICLES.map(([name, plate, type, seats, mileage, days]) => ({
      id: vehicle.get(name)!, companyId, name, plate, type, seats, mileage, inspectionDue: addDays(today, days),
      status: shifts.some(shift => shift.vehicleId === vehicle.get(name) && shift.status === 'active') ? 'on-route' as const : 'available' as const,
    }))).run()

    const maintenance = [
      { vehicle: 'Truck 7', type: 'repair', date: addDays(next, 2), status: 'scheduled', odometer: null, cost: 128_000, notes: 'front brakes, pads and rotors' },
      { vehicle: 'Truck 3', type: 'inspection', date: addDays(today, 14), status: 'scheduled', odometer: null, cost: null, notes: 'annual inspection' },
      { vehicle: 'Hydrovac 11', type: 'service', date: addDays(today, -20), status: 'completed', odometer: 182_900, cost: 94_500, notes: 'blower oil and filters' },
      { vehicle: 'Hydrovac 12', type: 'repair', date: addDays(today, -41), status: 'completed', odometer: 95_120, cost: 211_000, notes: 'boom hose replaced' },
      { vehicle: 'Service 2', type: 'service', date: addDays(today, -63), status: 'completed', odometer: 119_800, cost: 31_000, notes: null },
    ] as const
    const records = maintenance.map(({ vehicle: name, ...record }) => ({ id: id(), companyId, vehicleId: vehicle.get(name)!, createdBy: hana.id, ...record }))
    tx.insert(schema.maintenanceRecords).values(records).run()

    // how next week came together: written up on friday, then a few corrections
    type Change = { action: 'created' | 'updated' | 'deleted', before: Shift | null, after: Shift | null, by: typeof dana, hours: number }
    const history: Change[] = []
    const planned = shifts.filter(shift => shift.date >= next)
    planned.forEach((shift, index) => {
      if (shift === overlap) return
      history.push({ action: 'created', before: null, after: shift, by: hana, hours: 50 - index * 0.02 })
    })
    const edits: { shift: Shift, was: Partial<Shift>, by: typeof dana, hours: number }[] = [
      { shift: planned.find(s => s.employeeId === crew.get('Sam Tremblay') && s.date === addDays(next, 2))!, was: { employeeId: crew.get('Luc Desjardins')! }, by: hana, hours: 27 },
      { shift: planned.find(s => s.employeeId === crew.get('Jo Haverkamp') && s.date === addDays(next, 3))!, was: { startTime: '10:00', endTime: '18:30' }, by: dana, hours: 21 },
      { shift: planned.find(s => s.employeeId === crew.get('Ellie Byrne') && s.date === addDays(next, 5))!, was: { date: addDays(next, 6) }, by: hana, hours: 6 },
    ]
    for (const { shift, was, by, hours } of edits) {
      const before = { ...shift, ...was }
      history.find(change => change.after === shift)!.after = before
      shift.version = 2
      history.push({ action: 'updated', before, after: shift, by, hours })
    }
    history.push({ action: 'created', before: null, after: overlap, by: dana, hours: 3 })
    history.sort((a, b) => b.hours - a.hours)
    tx.insert(schema.shiftChanges).values(history.map((change, index) => ({
      id: id(), seq: index + 1, companyId, shiftId: (change.after ?? change.before)!.id, userId: change.by.id, userName: change.by.name,
      action: change.action, before: change.before && JSON.stringify(change.before), after: change.after && JSON.stringify(change.after), createdAt: hoursAgo(change.hours),
    }))).run()
    tx.insert(schema.shifts).values(shifts.map(shift => ({ ...shift, companyId, createdAt: hoursAgo(24 * 8) }))).run()

    tx.insert(schema.shiftTemplates).values([
      { id: id(), companyId, name: 'Marcus, weekday mornings', employeeId: crew.get('Marcus Oyelaran')!, vehicleId: vehicle.get('Hydrovac 11')!, startTime: '06:00', endTime: '14:00', weekdays: '[1,2,3,4,5]', createdBy: hana.id },
      { id: id(), companyId, name: 'Tom, nights', employeeId: crew.get('Tom Kowalczyk')!, vehicleId: vehicle.get('Hydrovac 11')!, startTime: '18:00', endTime: '04:00', weekdays: '[1,2,3,4]', createdBy: hana.id },
    ]).run()

    const preTrip = [
      ['Lights and signals', 'headlights, brake lights, beacons'], ['Tires', 'pressure, tread, wheel nuts'], ['Brakes', 'air pressure builds, no leaks'],
      ['Vac system', 'blower, hoses, boom, dig tube'], ['Water', 'tank full, pump and wand working'], ['Safety gear', 'extinguisher, first aid kit, cones, triangles'],
    ].map(([name, description]) => ({ name: name!, description: description! }))
    const inspection = { id: id(), companyId, name: 'Hydrovac pre-trip', description: 'before the first job of the day', steps: JSON.stringify(preTrip), status: 'active' as const, createdBy: hana.id }
    const returning = {
      id: id(), companyId, name: 'End of day', description: 'when a truck comes back to the yard', status: 'active' as const, createdBy: hana.id,
      steps: JSON.stringify([
        { name: 'Debris tank emptied', description: 'and logged at the dump site' }, { name: 'Fuel above half', description: '' }, { name: 'Damage', description: 'walk round it once' }, { name: 'Keys back on the board', description: '' },
      ]),
    }
    tx.insert(schema.workflows).values([inspection, returning]).run()
    const answered = (failAt: number, upTo: number) => JSON.stringify(preTrip.map((step, index) => ({
      ...step, result: index >= upTo ? null : index === failAt ? 'fail' : 'pass', note: index === failAt ? 'left rear marker light is out' : '',
      by: index < upTo ? marcus.name : null, at: index < upTo ? hoursAgo(26).toISOString() : null,
    })))
    tx.insert(schema.workflowRuns).values([
      { id: id(), companyId, workflowId: inspection.id, vehicleId: vehicle.get('Hydrovac 11')!, steps: answered(0, 6), startedBy: marcus.id, startedByName: marcus.name, completedAt: hoursAgo(26), createdAt: hoursAgo(26.3) },
      { id: id(), companyId, workflowId: inspection.id, vehicleId: vehicle.get('Hydrovac 11')!, steps: answered(-1, 3), startedBy: marcus.id, startedByName: marcus.name, createdAt: hoursAgo(1) },
    ]).run()

    const said: [typeof dana, string, string, number][] = [
      [hana, 'dispatch', 'lagoon job wants a second load on tuesday. who has room?', 5],
      [dana, 'dispatch', 'put Marcus on it with Truck 5 after his morning. check it doesn\'t clash', 3],
      [marcus, 'general', 'left rear marker is out on Hydrovac 11, wrote it on the pre-trip', 25],
      [hana, 'shop', 'Truck 7 goes in for brakes next wednesday. it still has a shift on it', 20],
    ]
    tx.insert(schema.messages).values(said.map(([by, channelId, content, hours]) => ({
      id: id(), companyId, channelId, userId: by.id, userName: by.name, content, createdAt: hoursAgo(hours),
    }))).run()
    tx.insert(schema.comments).values({
      id: id(), companyId, entityType: 'shift', entityId: overlap.id, userId: hana.id, userName: hana.name, content: 'he\'s on Hydrovac 11 until 14:00 that day', createdAt: hoursAgo(2),
    }).run()
    tx.insert(schema.approvals).values({
      id: id(), companyId, entityType: 'maintenance', entityId: records[0]!.id, requestedBy: hana.id, assignedTo: dana.id, note: 'quote is 1,280 with parts. ok to book it?', createdAt: hoursAgo(19),
    }).run()
    tx.insert(schema.notifications).values({
      id: id(), companyId, userId: dana.id, type: 'approval', title: 'Hana Sato needs a sign-off', message: 'repair on Truck 7', metadata: '{"link":"/approvals"}', createdAt: hoursAgo(19),
    }).run()
    return { companyId, admin: dana, manager: hana, operator: marcus }
  })
}
