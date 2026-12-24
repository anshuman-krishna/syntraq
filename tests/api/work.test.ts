import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '../../server/db/client'
import { invites, subscriptions, users } from '../../server/db/schema'
import * as email from '../../server/services/email'
import type { UserRole } from '../../shared/access'
import { addDays, todayIn } from '../../shared/time'
import { newId } from '../../server/utils/crypto'
import { resetLimits } from '../../server/utils/limit'
import { Client, crewInput, idOf, newCompany, newMember, PASSWORD, startServer, vehicleInput } from '../server'

let server: Awaited<ReturnType<typeof startServer>>
let admin: Client
let companyId: string
let userId: string
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  resetLimits()
  ;({ admin, companyId, userId } = await newCompany(server.url, 'Acme'))
  db.insert(subscriptions).values({ id: newId(), companyId, planId: 'pln-002' }).run()
})

describe('the team', () => {
  const invite = async (address: string, role = 'manager') => {
    const { body } = await admin.post<{ id: string, link: string, sent: boolean }>('/api/team/invites', { email: address, role })
    return { ...body, token: new URL(body.link).hash.slice(1) }
  }

  it('invites someone who joins with their role, once', async () => {
    const { token, sent } = await invite('hana@example.com')
    expect(sent).toBe(false)
    const hana = new Client(server.url)
    expect((await hana.post('/api/invites/lookup', { token })).body).toEqual({ email: 'hana@example.com', companyName: 'Acme' })
    expect((await hana.post('/api/invites/accept', { token, name: 'Hana', password: PASSWORD })).status).toBe(200)
    expect((await hana.get('/api/auth/me')).body).toMatchObject({ user: { role: 'manager', companyName: 'Acme' } })
    expect((await new Client(server.url).post('/api/invites/accept', { token, name: 'x', password: PASSWORD })).status).toBe(404)
  })

  it('stores only a hash of the invite, and lets it lapse or be withdrawn', async () => {
    const { id, token } = await invite('one@example.com')
    expect(JSON.stringify(db.select().from(invites).where(eq(invites.id, id)).get())).not.toContain(token)
    db.update(invites).set({ expiresAt: new Date(0) }).where(eq(invites.id, id)).run()
    expect((await admin.post('/api/invites/lookup', { token })).status).toBe(404)
    const second = await invite('two@example.com')
    await admin.delete(`/api/team/invites/${second.id}`)
    expect((await admin.post('/api/invites/lookup', { token: second.token })).status).toBe(404)
  })

  it('escapes names in the mail it sends', () => {
    const { html, text } = email.renderMail({ to: 'x', subject: 's', lines: ['hi <img src=x onerror=alert(1)>,'], link: { label: '"a"', url: 'https://e.example/?a=1&b=2' } })
    expect(html).not.toContain('<img')
    expect(html).toContain('a=1&#38;b=2')
    expect(text).toContain('<img src=x')
  })

  it('counts open invites against the seats on the plan', async () => {
    db.update(subscriptions).set({ status: 'cancelled' }).where(eq(subscriptions.companyId, companyId)).run()
    await invite('a@example.com')
    await invite('b@example.com')
    expect((await admin.post('/api/team/invites', { email: 'c@example.com', role: 'operator' })).status).toBe(403)
  })

  it('never ends up without an admin', async () => {
    expect((await admin.patch(`/api/team/${userId}`, { role: 'operator' })).status).toBe(409)
    expect((await admin.patch(`/api/team/${userId}`, { disabled: true })).status).toBe(409)
    const second = await newMember(server.url, companyId, 'admin')
    expect((await second.client.patch(`/api/team/${userId}`, { role: 'operator' })).status).toBe(200)
    expect((await admin.get('/api/team')).status).toBe(403)
  })
})

describe('checklists', () => {
  it('runs a copy of the steps, wants a reason for a fail, and finishes once every step has an answer', async () => {
    const id = await idOf(admin.post('/api/checklists', { name: 'pre-trip', steps: [{ name: 'tires' }, { name: 'lights' }] }))
    const truck = await idOf(admin.post('/api/fleet/vehicles', vehicleInput('Truck 1')))
    const { client } = await newMember(server.url, companyId, 'operator')
    const run = await idOf(client.post('/api/checklists/runs', { workflowId: id, vehicleId: truck }))
    await admin.put(`/api/checklists/${id}`, { name: 'pre-trip', steps: [{ name: 'only this now' }] })
    const tick = (body: Record<string, unknown>) => client.patch<{ completedAt: string | null, failed: number }>(`/api/checklists/runs/${run}`, body)

    expect((await tick({ step: 0, result: 'pass' })).body.completedAt).toBeNull()
    expect((await tick({ step: 1, result: 'fail' })).status).toBe(400)
    expect((await tick({ step: 7, result: 'pass' })).status).toBe(404)
    const finish = () => client.post<{ completedAt: string | null, message?: string }>(`/api/checklists/runs/${run}/finish`)
    expect((await finish()).body.message).toBe('one step has no answer yet')
    expect((await tick({ step: 1, result: 'pass' })).body).toMatchObject({ failed: 0, completedAt: null })
    const changed = await tick({ step: 1, result: 'fail', note: 'left marker out' })
    expect(changed.body).toMatchObject({ failed: 1, vehicleName: 'Truck 1', completedAt: null, steps: [{ name: 'tires', by: 'operator person' }, { name: 'lights', note: 'left marker out' }] })
    expect((await finish()).body.completedAt).toBeTruthy()
    expect([(await tick({ step: 0, result: null })).status, (await finish()).status]).toEqual([409, 409])
    expect((await admin.delete(`/api/checklists/${id}`)).status).toBe(409)
  })

  it('tells the shop when one finishes with something wrong', async () => {
    const id = await idOf(admin.post('/api/checklists', { name: 'pre-trip', steps: [{ name: 'tires' }] }))
    // the form sends numbers as they were typed
    await admin.post('/api/automations', {
      name: 'failed pre-trip', trigger: 'workflow.completed', conditions: [{ field: 'failed', operator: 'greater_than', value: '0' }], notify: [userId], message: 'have a look',
    })
    const { client } = await newMember(server.url, companyId, 'operator')
    const fill = async (answer: Record<string, unknown>) => {
      const run = await idOf(client.post('/api/checklists/runs', { workflowId: id }))
      await client.patch(`/api/checklists/runs/${run}`, { step: 0, ...answer })
      await client.post(`/api/checklists/runs/${run}/finish`)
      return (await admin.get<{ items: { title: string }[] }>('/api/notifications')).body.items.map(item => item.title)
    }
    expect(await fill({ result: 'pass' })).toEqual([])
    expect(await fill({ result: 'fail', note: 'flat' })).toEqual(['failed pre-trip'])
  })
})

describe('the shop', () => {
  it('moves the vehicle with its paperwork', async () => {
    const truck = await idOf(admin.post('/api/fleet/vehicles', vehicleInput('Truck 1', { mileage: 1000 })))
    const record = { vehicleId: truck, type: 'inspection', date: '2026-03-02', status: 'in-progress' }
    const id = await idOf(admin.post('/api/fleet/maintenance', record))
    const vehicle = async () => (await admin.get<{ vehicles: Record<string, unknown>[] }>('/api/fleet')).body.vehicles[0]
    expect(await vehicle()).toMatchObject({ status: 'maintenance' })
    await admin.put(`/api/fleet/maintenance/${id}`, { ...record, status: 'completed', odometer: 1500, cost: 12_000 })
    expect(await vehicle()).toMatchObject({ status: 'available', mileage: 1500, inspectionDue: '2027-03-02' })
  })
})

describe('sign-offs', () => {
  it('go to a manager, who isn\'t the person asking', async () => {
    const operator = await newMember(server.url, companyId, 'operator')
    const manager = await newMember(server.url, companyId, 'manager')
    const other = await newMember(server.url, companyId, 'manager')
    const crew = await idOf(admin.post('/api/crew', crewInput('Ana')))
    const { body: { shift } } = await admin.post<{ shift: { id: string } }>('/api/shifts', { employeeId: crew, date: '2026-03-03', startTime: '08:00', endTime: '16:00' })
    const ask = (client: Client, assignedTo: string) => client.post<{ id: string }>('/api/approvals', { entityType: 'shift', entityId: shift.id, assignedTo, note: 'overtime?' })
    const answer = (client: Client, id: string) => client.post(`/api/approvals/${id}/resolve`, { status: 'approved' })

    expect((await ask(operator.client, operator.id)).status).toBe(400)
    expect((await ask(manager.client, operator.id)).status).toBe(400)
    const own = (await ask(manager.client, other.id)).body.id
    expect((await answer(manager.client, own)).status).toBe(403)
    const { id } = (await ask(operator.client, manager.id)).body
    expect((await answer(operator.client, id)).status).toBe(403)
    expect((await answer(other.client, id)).status).toBe(403)
    expect((await answer(manager.client, id)).status).toBe(200)
    expect((await answer(manager.client, id)).status).toBe(409)
    expect((await operator.client.get('/api/approvals')).body).toMatchObject({ approvals: expect.arrayContaining([expect.objectContaining({ id, status: 'approved', mine: true, subject: expect.stringContaining('Ana') })]) })
    expect((await operator.client.get('/api/notifications')).body).toMatchObject({ unread: 1 })

    // what managers ask each other can be about a person, so crew get their own requests and nothing else
    const seen = async (client: Client) => (await client.get<{ approvals: { id: string }[] }>('/api/approvals')).body.approvals.map(item => item.id)
    expect(await seen(operator.client)).toEqual([id])
    expect(await seen(other.client)).toEqual(expect.arrayContaining([id, own]))
  })
})

describe('talk', () => {
  it('pages back through a channel', async () => {
    for (let i = 0; i < 53; i++) await admin.post('/api/messages', { channelId: 'dispatch', content: `message ${i}` })
    const { body } = await admin.get<{ messages: { content: string }[], more: boolean }>('/api/messages?channelId=dispatch')
    expect([body.messages.length, body.messages.at(-1)!.content, body.more]).toEqual([50, 'message 52', true])
    expect((await admin.get<{ messages: unknown[] }>('/api/messages?channelId=general')).body.messages).toEqual([])
    expect((await admin.post('/api/messages', { channelId: 'secret', content: 'x' })).status).toBe(400)
  })

  it('tells the others on a thread', async () => {
    const employeeId = await idOf(admin.post('/api/crew', crewInput('Ana')))
    const { body: { shift } } = await admin.post<{ shift: { id: string } }>('/api/shifts', { employeeId, date: '2026-06-01', startTime: '08:00', endTime: '16:00' })
    const { client } = await newMember(server.url, companyId, 'operator')
    const shiftId = shift.id
    await admin.post('/api/comments', { shiftId, content: 'gate code is 4417' })
    const id = await idOf(client.post('/api/comments', { shiftId, content: 'got it' }))
    expect((await admin.get('/api/notifications')).body).toMatchObject({ items: [{ type: 'comment', message: 'got it', link: `/roster?date=2026-06-01&shift=${shiftId}` }] })
    await admin.patch(`/api/comments/${id}`, { resolved: true })
    expect((await client.get<{ resolved: boolean }[]>(`/api/comments?shiftId=${shiftId}`)).body.map(comment => comment.resolved)).toEqual([false, true])
  })
})

describe('exports and search', () => {
  it('writes csv that a spreadsheet opens as text', async () => {
    await admin.post('/api/crew', crewInput('=HYPERLINK("https://evil.example","pay")', { phone: '+1 (555) 010-0100' }))
    const reply = await admin.get('/api/export/employees')
    expect(reply.headers.get('content-type')).toContain('text/csv')
    expect(reply.headers.get('content-disposition')).toMatch(/^attachment; filename="syntraq-employees-[\d-]+\.csv"$/)
    const [header, row] = reply.text.split('\r\n')
    expect(header).toBe('id,name,role,email,phone,hireDate,status')
    expect(row).toContain('"\'=HYPERLINK(""https://evil.example"",""pay"")"')
    expect(row).toContain(',+1 (555) 010-0100,')
    expect(JSON.parse((await admin.get('/api/export/employees?format=json')).text)).toHaveLength(1)
    expect((await admin.get('/api/export/users')).status).toBe(400)
  })

  it('keeps the audit log to admins and records exports in it', async () => {
    const { client } = await newMember(server.url, companyId, 'manager')
    expect((await client.get('/api/export/shifts')).status).toBe(200)
    expect((await client.get('/api/export/audit')).status).toBe(403)
    expect((await admin.get('/api/audit')).body).toMatchObject([{ action: 'data.exported', userName: 'manager person' }])
  })

  it('searches names and plates, and treats wildcards as text', async () => {
    await admin.post('/api/crew', crewInput('Priya'))
    await admin.post('/api/fleet/vehicles', vehicleInput('Hydrovac 11', { plate: 'HVX 1183' }))
    expect((await admin.get('/api/search?q=hvx')).body).toMatchObject([{ type: 'vehicle', label: 'Hydrovac 11' }])
    expect((await admin.get('/api/search?q=PRI')).body).toMatchObject([{ type: 'crew', label: 'Priya' }])
    await admin.post('/api/fleet/vehicles', vehicleInput('Spare_2 (50%)', { plate: 'AB 1' }))
    for (const q of ['e_2', '50%25', 'spare_2 (50%25)']) expect((await admin.get(`/api/search?q=${q}`)).body).toMatchObject([{ label: 'Spare_2 (50%)' }])
    for (const q of ['p', '', '__', '%25%25', '%5C%5C', 'h_drovac']) expect((await admin.get(`/api/search?q=${q}`)).body).toEqual([])
  })

  it('shows contact details to managers only', async () => {
    await admin.post('/api/crew', crewInput('Priya'))
    const { client } = await newMember(server.url, companyId, 'operator')
    expect((await admin.get<object[]>('/api/crew')).body[0]).toHaveProperty('phone')
    expect((await client.get<object[]>('/api/crew')).body[0]).not.toHaveProperty('phone')
  })
})

describe('the assistant', () => {
  it('is off without a key, and sends no contact details or ids with one', async () => {
    expect((await admin.post('/api/assistant', { messages: [{ role: 'user', content: 'who is on?' }] })).status).toBe(404)
    const crew = await idOf(admin.post('/api/crew', crewInput('Ana', { email: 'ana.private@example.com', phone: '555-7777' })))
    const { rosterForPrompt } = await import('../../server/services/assistant')
    const user = db.select().from(users).where(eq(users.id, userId)).get()!
    const prompt = rosterForPrompt({ ...user, companyName: 'Acme', timezone: 'UTC', demo: false, sessionId: '' })
    expect(prompt).toContain('Ana')
    for (const secret of ['ana.private', '555-7777', crew, companyId]) expect(prompt).not.toContain(secret)

    const today = todayIn('UTC')
    await admin.post('/api/shifts', { employeeId: crew, date: addDays(today, 1), startTime: '14:00', endTime: '23:00' })
    await admin.post('/api/shifts', { employeeId: crew, date: addDays(today, 2), startTime: '05:00', endTime: '12:00' })
    const conflictsFor = (role: UserRole) =>
      (JSON.parse(rosterForPrompt({ ...user, email: 'someone@example.com', role, companyName: 'Acme', timezone: 'UTC', demo: false, sessionId: '' })) as { conflicts: string[] }).conflicts
    expect(conflictsFor('manager')).toHaveLength(1)
    expect(conflictsFor('operator')).toEqual([])
  })
})

it('passes browser errors to the operator\'s collector', async () => {
  const post = vi.spyOn(globalThis, 'fetch')
  process.env.ERROR_WEBHOOK_URL = 'http://collector.internal/errors'
  try {
    const real = post.getMockImplementation()
    post.mockImplementation((...args) => String(args[0]).includes('collector') ? Promise.reject(new Error('down')) : (real ?? fetchReal)(...args))
    expect((await admin.post('/api/client-error', { message: 'boom', path: '/roster' })).status).toBe(200)
    const call = post.mock.calls.find(([target]) => String(target).includes('collector'))!
    expect(JSON.parse(call[1]!.body as string)).toMatchObject({ source: 'client', message: 'boom', path: '/roster' })
  } finally {
    post.mockRestore()
    delete process.env.ERROR_WEBHOOK_URL
  }
})
const fetchReal = globalThis.fetch
