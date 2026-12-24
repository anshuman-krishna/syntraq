import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { db } from '../../server/db/client'
import { subscriptions } from '../../server/db/schema'
import { newId } from '../../server/utils/crypto'
import { resetLimits } from '../../server/utils/limit'
import { crewInput, idOf, newCompany, newMember, startServer, vehicleInput } from '../server'

// company a owns one of everything. company b's admin then tries every route that takes
// an id with a's ids, and reads every list looking for a's data.

const CANARY = 'canary'
let server: Awaited<ReturnType<typeof startServer>>
let a: Awaited<ReturnType<typeof newCompany>>
let b: Awaited<ReturnType<typeof newCompany>>
const ids: Record<string, string> = {}
let bodies: Record<string, unknown> = {}

beforeAll(async () => {
  server = await startServer()
  a = await newCompany(server.url, `${CANARY} co`)
  b = await newCompany(server.url, 'other co')
  for (const { companyId } of [a, b]) db.insert(subscriptions).values({ id: newId(), companyId, planId: 'pln-003' }).run()
  const manager = await newMember(server.url, a.companyId, 'manager')

  const { admin } = a
  const crew = crewInput(`${CANARY} driver`)
  const vehicle = vehicleInput(`${CANARY} truck`)
  ids.crew = await idOf(admin.post('/api/crew', crew))
  ids.vehicle = await idOf(admin.post('/api/fleet/vehicles', vehicle))
  const maintenance = { vehicleId: ids.vehicle, type: 'service', date: '2026-03-02', notes: CANARY }
  ids.maintenance = await idOf(admin.post('/api/fleet/maintenance', maintenance))
  const shift = { employeeId: ids.crew, vehicleId: ids.vehicle, date: '2026-03-03', startTime: '08:00', endTime: '16:00', notes: CANARY }
  const made = await admin.post<{ shift: { id: string }, changeId: string }>('/api/shifts', shift)
  ids.shift = made.body.shift.id
  ids.change = made.body.changeId
  const template = { name: CANARY, employeeId: ids.crew, startTime: '08:00', endTime: '16:00', weekdays: [1] }
  ids.template = await idOf(admin.post('/api/shift-templates', template))
  ids.view = await idOf(admin.post('/api/saved-views', { name: CANARY, filters: {} }))
  const checklist = { name: CANARY, steps: [{ name: 'tires' }] }
  ids.checklist = await idOf(admin.post('/api/checklists', checklist))
  ids.run = await idOf(admin.post('/api/checklists/runs', { workflowId: ids.checklist }))
  ids.comment = await idOf(admin.post('/api/comments', { entityType: 'shift', entityId: ids.shift, content: CANARY }))
  ids.approval = await idOf(manager.client.post('/api/approvals', { entityType: 'shift', entityId: ids.shift, assignedTo: a.userId, note: CANARY }))
  ids.key = await idOf(admin.post('/api/api-keys', { name: CANARY, scopes: ['shifts'] }))
  const webhook = { url: 'https://example.com/canary', eventTypes: ['shift.created'] }
  ids.webhook = await idOf(admin.post('/api/webhooks', webhook))
  const automation = { name: CANARY, trigger: 'shift.updated', notify: [b.userId], message: 'hello' }
  ids.automation = await idOf(admin.post('/api/automations', { ...automation, notify: [a.userId] }))
  ids.invite = await idOf(admin.post('/api/team/invites', { email: 'canary@example.com', role: 'operator' }))
  ids.session = (await admin.get<{ id: string }[]>('/api/auth/sessions')).body[0]!.id
  await admin.post('/api/messages', { channelId: 'general', content: CANARY })

  bodies = {
    'crew/[id].put.ts': crew,
    'fleet/vehicles/[id].put.ts': vehicle,
    'fleet/maintenance/[id].put.ts': maintenance,
    'shifts/[id]/index.patch.ts': { version: 1, notes: 'x' },
    'shifts/[id]/clock.post.ts': { action: 'start' },
    'shift-templates/[id]/apply.post.ts': { weekStart: '2026-03-09' },
    'checklists/[id].put.ts': checklist,
    'checklists/runs/[id].patch.ts': { step: 0, result: 'pass' },
    'comments/[id].patch.ts': { resolved: true },
    'approvals/[id]/resolve.post.ts': { status: 'approved' },
    'webhooks/[id]/index.put.ts': webhook,
    'automations/[id].put.ts': automation,
    'team/[id].patch.ts': { role: 'operator' },
  }
})
afterAll(() => server.stop())
beforeEach(resetLimits)

const OWNER: Record<string, string> = {
  'crew': 'crew', 'fleet/vehicles': 'vehicle', 'fleet/maintenance': 'maintenance', 'shifts': 'shift', 'shift-templates': 'template', 'saved-views': 'view',
  'checklists': 'checklist', 'checklists/runs': 'run', 'comments': 'comment', 'approvals': 'approval', 'api-keys': 'key', 'webhooks': 'webhook',
  'automations': 'automation', 'team': 'user', 'team/invites': 'invite', 'auth/sessions': 'session', 'auth/oauth/links': 'crew',
}

it('finds nothing by an id from another company', async () => {
  ids.user = a.userId
  const routes = server.routes.filter(route => route.path.includes(':id') && typeof route.access === 'string')
  for (const route of routes) {
    resetLimits()
    const owner = OWNER[route.file.slice(0, route.file.indexOf('/[id]'))]
    expect(owner, `${route.file} isn't in the table above`).toBeDefined()
    const reply = await b.admin.send(route.method, route.path.replace(':id', ids[owner!]!), route.method === 'GET' ? undefined : bodies[route.file] ?? {})
    // another company's shift has no history rather than an error
    if (route.file === 'shifts/[id]/history.get.ts') expect(reply.body).toEqual([])
    // saving a rule for someone on another team is refused before the rule is looked up
    else if (route.file === 'automations/[id].put.ts') expect([route.file, reply.status]).toEqual([route.file, reply.status === 400 ? 400 : 404])
    else expect([route.file, reply.status, reply.text]).toEqual([route.file, 404, reply.text])
  }
  expect(routes.length).toBeGreaterThan(25)
})

it('refuses to build on something from another company', async () => {
  const own = await idOf(b.admin.post('/api/crew', crewInput('own')))
  const attempts: [string, unknown][] = [
    ['/api/shifts', { employeeId: ids.crew, date: '2026-03-03', startTime: '08:00', endTime: '16:00' }],
    ['/api/shifts', { employeeId: own, vehicleId: ids.vehicle, date: '2026-03-03', startTime: '08:00', endTime: '16:00' }],
    ['/api/shift-templates', { name: 'x', employeeId: ids.crew, startTime: '08:00', endTime: '16:00', weekdays: [1] }],
    ['/api/fleet/maintenance', { vehicleId: ids.vehicle, type: 'service', date: '2026-03-02' }],
    ['/api/checklists/runs', { workflowId: ids.checklist }],
    ['/api/comments', { entityType: 'shift', entityId: ids.shift, content: 'x' }],
    ['/api/approvals', { entityType: 'shift', entityId: ids.shift, assignedTo: b.userId, note: null }],
    ['/api/roster/undo', { changeIds: [ids.change] }],
  ]
  for (const [path, body] of attempts) expect([path, (await b.admin.post(path, body)).status]).toEqual([path, 404])
  expect((await b.admin.post('/api/automations', { name: 'x', trigger: 'shift.created', notify: [a.userId], message: 'x' })).status).toBe(400)
})

it('shows none of company a in any list company b can read', async () => {
  const query: Record<string, string> = {
    '/api/roster': '?from=2026-03-01&to=2026-03-31', '/api/roster/changes': '?from=2026-03-01&to=2026-03-31', '/api/reports/hours': '?from=2026-03-01&to=2026-03-31',
    '/api/search': `?q=${CANARY}`, '/api/messages': '?channelId=general', '/api/comments': `?entityType=shift&entityId=${ids.shift}`,
  }
  const lists = server.routes.filter(route => route.method === 'GET' && !route.path.includes(':') && typeof route.access === 'string' && route.file !== 'live.get.ts')
  for (const route of lists) {
    const path = route.path + (query[route.path] ?? '')
    const seenByOwner = await a.admin.get(path)
    const reply = await b.admin.get(path)
    expect([path, seenByOwner.status, reply.status]).toEqual([path, 200, 200])
    for (const secret of [CANARY, a.companyId, ...Object.values(ids)]) expect(reply.text.includes(secret), `${path} leaks ${secret}`).toBe(false)
  }
  for (const name of ['shifts', 'employees', 'vehicles', 'audit']) {
    expect((await a.admin.get(`/api/export/${name}`)).text).toMatch(/canary|created/)
    expect((await b.admin.get(`/api/export/${name}`)).text).not.toContain(CANARY)
  }
})

it('gives an api key its own company and nothing else', async () => {
  const { body: { key } } = await b.admin.post<{ key: string }>('/api/api-keys', { name: 'all', scopes: ['employees', 'shifts', 'vehicles', 'workflows'] })
  const headers = { authorization: `Bearer ${key}` }
  for (const kind of ['employees', 'shifts', 'vehicles', 'workflows']) {
    const reply = await b.admin.get(`/api/public/${kind}`, headers)
    expect(reply.status).toBe(200)
    expect(reply.text).not.toContain(CANARY)
  }
  for (const [kind, id] of [['employees', ids.crew], ['shifts', ids.shift], ['vehicles', ids.vehicle]]) {
    expect((await b.admin.get(`/api/public/${kind}/${id}`, headers)).status).toBe(404)
  }
})
