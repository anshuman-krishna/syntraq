import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '../../server/db/client'
import { employees, shifts, subscriptions, users } from '../../server/db/schema'
import { newId } from '../../server/utils/crypto'
import { resetLimits } from '../../server/utils/limit'
import type { Conflict, Shift } from '../../shared/roster'
import { addDays, todayIn, weekStart } from '../../shared/time'
import { type Client, crewInput, idOf, newCompany, newMember, startServer, vehicleInput } from '../server'

interface Saved {
  shift: Shift
  warnings: Conflict[]
  changeId: string
}

let server: Awaited<ReturnType<typeof startServer>>
let admin: Client
let companyId: string
let ana: string
let ben: string
let truck: string
const MONDAY = '2026-06-01'

beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  resetLimits()
  const company = await newCompany(server.url, 'Acme')
  ;({ admin, companyId } = company)
  db.insert(subscriptions).values({ id: newId(), companyId, planId: 'pln-002' }).run()
  ana = await idOf(admin.post('/api/crew', crewInput('Ana')))
  ben = await idOf(admin.post('/api/crew', crewInput('Ben')))
  truck = await idOf(admin.post('/api/fleet/vehicles', vehicleInput('Truck 1')))
})

const shift = (extra: Partial<Shift> = {}) => ({ employeeId: ana, date: MONDAY, startTime: '08:00', endTime: '16:00', ...extra })
const add = (extra: Partial<Shift> = {}, client = admin) => client.post<Saved>('/api/shifts', shift(extra))
const all = async () => (await admin.get<{ shifts: Shift[] }>(`/api/roster?from=${MONDAY}&to=${addDays(MONDAY, 13)}`)).body.shifts

describe('conflicts', () => {
  it('won\'t put someone in two places at once', async () => {
    await add()
    const clash = await add({ startTime: '15:00', endTime: '20:00' })
    expect(clash.status).toBe(409)
    expect(clash.body).toMatchObject({ message: expect.stringContaining('Ana has two shifts at once'), data: { conflicts: [{ kind: 'crew-overlap' }] } })
    expect((await add({ startTime: '16:00', endTime: '20:00' })).status).toBe(200)
    expect((await add({ employeeId: ben, startTime: '15:00', endTime: '20:00' })).status).toBe(200)
  })

  it('sees a night shift that runs into the next morning', async () => {
    await add({ startTime: '20:00', endTime: '06:00' })
    expect((await add({ date: addDays(MONDAY, 1), startTime: '05:00', endTime: '12:00' })).status).toBe(409)
  })

  it('fills a vehicle up to its seats', async () => {
    await add({ vehicleId: truck })
    expect((await add({ employeeId: ben, vehicleId: truck })).body).toMatchObject({ message: expect.stringContaining('Truck 1 is booked twice') })
    await admin.put(`/api/fleet/vehicles/${truck}`, vehicleInput('Truck 1', { seats: 2 }))
    expect((await add({ employeeId: ben, vehicleId: truck })).status).toBe(200)
  })

  it('saves with a warning when rest is short or the truck is in the shop', async () => {
    await admin.post('/api/fleet/maintenance', { vehicleId: truck, type: 'repair', date: addDays(MONDAY, 1) })
    await add({ startTime: '14:00', endTime: '23:00' })
    const tight = await add({ date: addDays(MONDAY, 1), startTime: '06:00', endTime: '12:00', vehicleId: truck })
    expect(tight.status).toBe(200)
    expect(tight.body.warnings.map(warning => warning.kind).sort()).toEqual(['short-rest', 'vehicle-in-shop'])
  })

  it('lets a shift that already clashes be described, but not made worse', async () => {
    const { body: { shift: first } } = await add()
    db.insert(shifts).values({ ...shift({ startTime: '10:00', endTime: '18:00' }), id: 'old', companyId }).run()
    expect((await admin.patch(`/api/shifts/${first.id}`, { version: 1, notes: 'known clash' })).status).toBe(200)
    expect((await admin.patch(`/api/shifts/${first.id}`, { version: 2, endTime: '17:00' })).status).toBe(409)
    expect((await admin.patch(`/api/shifts/${first.id}`, { version: 2, endTime: '10:00' })).status).toBe(200)
  })

  it('checks a cancelled shift again when it comes back', async () => {
    const { body: { shift: first } } = await add()
    await admin.patch(`/api/shifts/${first.id}`, { version: 1, status: 'cancelled' })
    expect((await add({ startTime: '09:00', endTime: '12:00' })).status).toBe(200)
    expect((await admin.patch(`/api/shifts/${first.id}`, { version: 2, status: 'scheduled' })).status).toBe(409)
  })
})

describe('editing', () => {
  it('changes only what was sent', async () => {
    const { body: { shift: made } } = await add({ notes: 'bring the long hose', vehicleId: truck })
    const { body } = await admin.patch<Saved>(`/api/shifts/${made.id}`, { version: 1, startTime: '09:00' })
    expect(body.shift).toEqual({ ...made, startTime: '09:00', version: 2 })
  })

  it('won\'t overwrite a change someone else made in the meantime', async () => {
    const { body: { shift: made } } = await add()
    const { client } = await newMember(server.url, companyId, 'manager')
    await client.patch(`/api/shifts/${made.id}`, { version: 1, startTime: '07:00' })
    const late = await admin.patch(`/api/shifts/${made.id}`, { version: 1, startTime: '10:00' })
    expect(late.status).toBe(409)
    expect(late.body).toMatchObject({ data: { stale: true, shift: { startTime: '07:00', version: 2 } } })
  })

  it('refuses times and dates that don\'t exist', async () => {
    for (const bad of [{ startTime: '25:00' }, { startTime: '8:00' }, { date: '2026-02-30' }, { endTime: '08:00' }]) expect((await add(bad)).status).toBe(400)
    const { body: { shift: made } } = await add()
    expect((await admin.patch(`/api/shifts/${made.id}`, { version: 1, endTime: '08:00' })).status).toBe(400)
  })
})

describe('history', () => {
  it('undoes and redoes a move', async () => {
    const { body: { shift: made } } = await add({ notes: 'keep me' })
    const { body: { changeId } } = await admin.patch<Saved>(`/api/shifts/${made.id}`, { version: 1, employeeId: ben, startTime: '10:00' })
    const undone = await admin.post<{ changeIds: string[] }>('/api/roster/undo', { changeIds: [changeId] })
    expect(undone.status).toBe(200)
    expect(await all()).toMatchObject([{ employeeId: ana, startTime: '08:00', notes: 'keep me' }])
    await admin.post('/api/roster/undo', { changeIds: undone.body.changeIds })
    expect(await all()).toMatchObject([{ employeeId: ben, startTime: '10:00' }])
    expect((await admin.post('/api/roster/undo', { changeIds: [changeId] })).status).toBe(409)
  })

  it('brings back a deleted shift under its old id', async () => {
    const { body: { shift: made } } = await add()
    const { body: { changeId } } = await admin.delete<{ changeId: string }>(`/api/shifts/${made.id}`)
    expect(await all()).toEqual([])
    await admin.post('/api/roster/undo', { changeIds: [changeId] })
    const [back] = await all()
    expect(back).toMatchObject({ id: made.id, startTime: '08:00' })
    // a tab still holding the old copy must not be able to write over the restored one
    expect(back!.version).toBeGreaterThan(made.version)
  })

  it('won\'t undo into a clash or over a later edit', async () => {
    const { body: { shift: made } } = await add()
    const { body: { changeId } } = await admin.patch<Saved>(`/api/shifts/${made.id}`, { version: 1, employeeId: ben })
    await add()
    expect((await admin.post('/api/roster/undo', { changeIds: [changeId] })).status).toBe(409)
    expect((await all()).filter(s => s.employeeId === ben)).toHaveLength(1)
  })

  it('tells who changed what, and leads from an empty week to the current one', async () => {
    const { client } = await newMember(server.url, companyId, 'manager')
    const { body: { shift: made } } = await add()
    await client.patch(`/api/shifts/${made.id}`, { version: 1, date: addDays(MONDAY, 2) })
    await add({ employeeId: ben })
    const { body: changes } = await admin.get<{ action: string, userName: string, before: Shift | null, after: Shift | null, shiftId: string }[]>(`/api/roster/changes?from=${MONDAY}&to=${addDays(MONDAY, 6)}`)
    expect(changes.map(change => [change.action, change.userName])).toEqual([['created', 'Acme admin'], ['updated', 'manager person'], ['created', 'Acme admin']])
    const replayed = new Map<string, Shift>()
    for (const { shiftId, after } of changes) {
      if (after) replayed.set(shiftId, after)
      else replayed.delete(shiftId)
    }
    const byId = (a: Shift, b: Shift) => a.id.localeCompare(b.id)
    expect([...replayed.values()].sort(byId)).toEqual((await all()).sort(byId))
    expect((await admin.get<unknown[]>(`/api/shifts/${made.id}/history`)).body).toHaveLength(2)
  })
})

describe('filling a week', () => {
  it('applies a template to the days it names', async () => {
    const id = await idOf(admin.post('/api/shift-templates', { name: 'ana', employeeId: ana, vehicleId: truck, startTime: '06:00', endTime: '14:00', weekdays: [1, 3, 5] }))
    expect((await admin.post(`/api/shift-templates/${id}/apply`, { weekStart: MONDAY })).body).toMatchObject({ added: 3, skipped: [] })
    expect((await all()).map(s => s.date)).toEqual([MONDAY, addDays(MONDAY, 2), addDays(MONDAY, 4)])
    // again: every one of them would now clash
    const again = await admin.post<{ added: number, skipped: string[] }>(`/api/shift-templates/${id}/apply`, { weekStart: MONDAY })
    expect([again.body.added, again.body.skipped.length]).toEqual([0, 3])
    expect((await admin.get<unknown[]>('/api/shift-templates')).body).toHaveLength(1)
    await admin.delete(`/api/shift-templates/${id}`)
    expect((await admin.get<unknown[]>('/api/shift-templates')).body).toEqual([])
  })

  it('copies a week around what is already there, and undoes the lot at once', async () => {
    await add()
    await add({ date: addDays(MONDAY, 1) })
    const { body: { shift: off } } = await add({ date: addDays(MONDAY, 2) })
    await admin.patch(`/api/shifts/${off.id}`, { version: 1, status: 'cancelled' })
    await add({ date: addDays(MONDAY, 8), startTime: '12:00', endTime: '18:00' })
    const copy = await admin.post<{ added: number, skipped: string[], changeIds: string[] }>('/api/roster/copy-week', { from: MONDAY, to: addDays(MONDAY, 7) })
    expect([copy.body.added, copy.body.skipped.length]).toEqual([1, 1])
    await admin.post('/api/roster/undo', { changeIds: copy.body.changeIds })
    expect((await all()).filter(s => s.date >= addDays(MONDAY, 7))).toHaveLength(1)
    expect((await admin.post('/api/roster/copy-week', { from: MONDAY, to: addDays(MONDAY, 3) })).status).toBe(400)
  })

  it('keeps saved views to the person who made them', async () => {
    const id = await idOf(admin.post('/api/saved-views', { name: 'drivers', filters: { role: 'driver' } }))
    const { client } = await newMember(server.url, companyId, 'admin')
    expect((await client.get('/api/saved-views')).body).toEqual([])
    expect((await client.delete(`/api/saved-views/${id}`)).status).toBe(404)
    expect((await admin.get('/api/saved-views')).body).toMatchObject([{ name: 'drivers', filters: { role: 'driver' } }])
    expect((await admin.delete(`/api/saved-views/${id}`)).status).toBe(200)
  })
})

describe('the crew\'s side', () => {
  it('lets people start and finish their own shift, and the truck follows', async () => {
    const { client, email } = await newMember(server.url, companyId, 'operator')
    const mine = await idOf(admin.post('/api/crew', crewInput('Cal', { email })))
    const date = todayIn('UTC')
    const own = (await add({ employeeId: mine, vehicleId: truck, date, startTime: '00:00', endTime: '23:59' })).body.shift
    const others = (await add({ date, startTime: '00:00', endTime: '23:59' })).body.shift
    const clock = (id: string, action: string) => client.post(`/api/shifts/${id}/clock`, { action })
    const truckStatus = async () => (await admin.get<{ vehicles: { status: string }[] }>('/api/fleet')).body.vehicles[0]!.status

    expect((await clock(others.id, 'start')).status).toBe(403)
    expect((await clock(own.id, 'finish')).status).toBe(409)
    expect((await clock(own.id, 'start')).status).toBe(200)
    expect(await truckStatus()).toBe('on-route')
    expect((await client.get<{ mine: { id: string }[] }>('/api/today')).body.mine.map(s => s.id)).toEqual([own.id])
    expect((await clock(own.id, 'finish')).status).toBe(200)
    expect(await truckStatus()).toBe('available')
  })

  it('won\'t let a shift start hours early or after it was due to end', async () => {
    const { client, email } = await newMember(server.url, companyId, 'operator')
    const mine = await idOf(admin.post('/api/crew', crewInput('Cal', { email })))
    const today = todayIn('UTC')
    const start = async (date: string) => {
      const { body: { shift: made } } = await add({ employeeId: mine, date, startTime: '08:00', endTime: '16:00' })
      return (await client.post(`/api/shifts/${made.id}/clock`, { action: 'start' })).body.message
    }
    expect(await start(addDays(today, 3))).toBe('a shift can be started from two hours before it begins')
    expect(await start(addDays(today, -3))).toBe('that shift is already over')
  })

  it('tells people about clashes and short rest on their own shifts, and planners about everyone\'s', async () => {
    const { client, email } = await newMember(server.url, companyId, 'operator')
    const { client: manager } = await newMember(server.url, companyId, 'manager')
    // v1 kept addresses as they were typed
    const mine = await idOf(admin.post('/api/crew', crewInput('Cal', { email })))
    db.update(employees).set({ email: email.toUpperCase() }).where(eq(employees.id, mine)).run()
    const next = addDays(weekStart(todayIn('UTC')), 8)
    for (const employeeId of [mine, ana]) {
      await add({ employeeId, date: next, startTime: '14:00', endTime: '23:00' })
      await add({ employeeId, date: addDays(next, 1), startTime: '05:00', endTime: '12:00' })
    }
    const told = async (who: Client) => (await who.get<{ conflicts: Conflict[] }>('/api/today')).body.conflicts.map(conflict => conflict.message.split(' ')[0]).sort()
    expect(await told(manager)).toEqual(['Ana', 'Cal'])
    expect(await told(client)).toEqual(['Cal'])
    expect((await client.get(`/api/roster?from=${next}&to=${next}`)).body).toMatchObject({ me: [mine] })
    expect((await manager.get(`/api/roster?from=${next}&to=${next}`)).body).toMatchObject({ me: [] })
    const { client: stranger } = await newMember(server.url, companyId, 'operator')
    expect(await told(stranger)).toEqual([])
  })

  it('tells them when their shift moves, unless they turned that off', async () => {
    const { client, email } = await newMember(server.url, companyId, 'operator')
    const mine = await idOf(admin.post('/api/crew', crewInput('Cal', { email })))
    const titles = async () => (await client.get<{ items: { title: string }[] }>('/api/notifications')).body.items.map(item => item.title).sort()
    const { body: { shift: made } } = await add({ employeeId: mine })
    await admin.patch(`/api/shifts/${made.id}`, { version: 1, startTime: '09:00' })
    expect(await titles()).toEqual(['you have a new shift', 'your shift changed'])
    await client.patch('/api/notifications/preferences', { roster: false })
    await admin.delete(`/api/shifts/${made.id}`)
    expect(await titles()).toHaveLength(2)
    await client.post('/api/notifications/read')
    expect((await client.get('/api/notifications')).body).toMatchObject({ unread: 0 })
  })
})

describe('plan limits', () => {
  it('counts shifts by the month they fall in', async () => {
    db.update(subscriptions).set({ status: 'cancelled' }).where(eq(subscriptions.companyId, companyId)).run()
    db.insert(shifts).values(Array.from({ length: 50 }, (_, i) => ({
      id: `${companyId}-${i}`, companyId, employeeId: ben, date: `2026-07-${String(i % 28 + 1).padStart(2, '0')}`, startTime: '00:00', endTime: '00:30', status: 'cancelled' as const,
    }))).run()
    const full = await add({ date: '2026-07-10' })
    expect([full.status, full.body]).toEqual([403, expect.objectContaining({ data: { limit: 'shifts' } })])
    expect((await add({ date: '2026-08-10' })).status).toBe(200)
  })

  it('stops at the free plan\'s five crew, and doesn\'t count people who left', async () => {
    db.update(subscriptions).set({ status: 'cancelled' }).where(eq(subscriptions.companyId, companyId)).run()
    for (const name of ['c', 'd', 'e']) await idOf(admin.post('/api/crew', crewInput(name)))
    expect((await admin.post('/api/crew', crewInput('f'))).status).toBe(403)
    await admin.put(`/api/crew/${ben}`, crewInput('Ben', { status: 'inactive' }))
    expect((await admin.post('/api/crew', crewInput('f'))).status).toBe(200)
    expect((await admin.put(`/api/crew/${ben}`, crewInput('Ben'))).status).toBe(403)
  })
})

it('reports hours, nights and days out', async () => {
  await add({ vehicleId: truck, startTime: '20:00', endTime: '06:00' })
  const { body: { shift: done } } = await add({ date: addDays(MONDAY, 5) })
  await admin.patch(`/api/shifts/${done.id}`, { version: 1, status: 'completed' })
  const { body } = await admin.get(`/api/reports/hours?from=${MONDAY}&to=${addDays(MONDAY, 6)}`)
  expect(body).toMatchObject({
    perCrew: [{ name: 'Ana', shifts: 2, rostered: 18, worked: 8, nights: 1, weekends: 1 }],
    idle: ['Ben'],
    perVehicle: [{ name: 'Truck 1', daysOut: 1, crewHours: 10 }],
  })
})

it('shows today in the company\'s own time zone', async () => {
  await admin.patch('/api/company', { timezone: 'Pacific/Kiritimati' })
  const { body } = await admin.get<{ date: string, until: string }>('/api/today')
  expect(body.date).toBe(todayIn('Pacific/Kiritimati'))
  expect(body.until).toBe(addDays(weekStart(body.date), 13))
  expect((await admin.patch('/api/company', { timezone: 'Mars/Olympus' })).status).toBe(400)
  expect(db.select().from(users).where(eq(users.companyId, companyId)).all()).toHaveLength(1)
})
