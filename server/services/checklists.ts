import { asc, desc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { vehicles, workflowRuns, workflows } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import { emit } from './events'
import { broadcast } from './live'
import { requireRoom } from './plans'

// the tables are called workflows because the public api is

interface Step {
  name: string
  description: string
}

interface RunStep extends Step {
  result: 'pass' | 'fail' | null
  note: string
  by: string | null
  at: string | null
}

interface ChecklistInput extends Step {
  steps: Step[]
  status: 'draft' | 'active' | 'archived'
}

const parseSteps = (json: string) => (JSON.parse(json) as Partial<Step>[])
  .map(step => ({ name: step.name ?? '', description: step.description ?? '' }))

export function listChecklists(companyId: string) {
  return db.select().from(workflows).where(eq(workflows.companyId, companyId)).orderBy(asc(workflows.name)).all()
    .map(({ id, name, description, steps, status, updatedAt }) =>
      ({ id, name, description: description ?? '', steps: parseSteps(steps), status, updatedAt }))
}

export function saveChecklist(actor: Actor, input: ChecklistInput, id?: string) {
  const values = { ...input, steps: JSON.stringify(input.steps), updatedAt: new Date() }
  if (id) {
    const { changes } = db.update(workflows).set(values).where(owned(workflows, actor.companyId, id)).run()
    if (!changes) fail(404, 'that checklist is gone')
  } else {
    requireRoom(actor.companyId, 'checklists')
  }
  const savedId = id ?? newId()
  if (!id) db.insert(workflows).values({ ...values, id: savedId, companyId: actor.companyId, createdBy: actor.id }).run()
  audit(actor, id ? 'checklist.updated' : 'checklist.created', 'workflow', savedId, { name: input.name })
  broadcast(actor.companyId, { type: 'changed', topic: 'checklists', by: actor.id })
  return { id: savedId }
}

export function removeChecklist(actor: Actor, id: string) {
  if (!db.select({ id: workflows.id }).from(workflows).where(owned(workflows, actor.companyId, id)).get()) fail(404, 'that checklist is gone')
  if (db.select({ id: workflowRuns.id }).from(workflowRuns).where(eq(workflowRuns.workflowId, id)).get()) {
    fail(409, 'people have filled this checklist in, so it can only be archived')
  }
  db.delete(workflows).where(eq(workflows.id, id)).run()
  audit(actor, 'checklist.deleted', 'workflow', id)
  broadcast(actor.companyId, { type: 'changed', topic: 'checklists', by: actor.id })
}

type RunRow = typeof workflowRuns.$inferSelect

function runView(row: RunRow, name: string, vehicleName: string | null) {
  const steps = JSON.parse(row.steps) as RunStep[]
  return {
    id: row.id, workflowId: row.workflowId, name, vehicleId: row.vehicleId, vehicleName, steps,
    startedByName: row.startedByName, createdAt: row.createdAt, completedAt: row.completedAt,
    failed: steps.filter(step => step.result === 'fail').length,
  }
}

const runQuery = () => db.select({ run: workflowRuns, name: workflows.name, vehicleName: vehicles.name }).from(workflowRuns)
  .innerJoin(workflows, eq(workflows.id, workflowRuns.workflowId))
  .leftJoin(vehicles, eq(vehicles.id, workflowRuns.vehicleId))

export function listRuns(companyId: string) {
  return runQuery().where(eq(workflowRuns.companyId, companyId)).orderBy(desc(workflowRuns.createdAt)).limit(50).all()
    .map(row => runView(row.run, row.name, row.vehicleName))
}

export function startRun(actor: Actor, workflowId: string, vehicleId: string | null) {
  const checklist = db.select().from(workflows).where(owned(workflows, actor.companyId, workflowId)).get() ?? fail(404, 'that checklist is gone')
  if (checklist.status !== 'active') fail(409, 'that checklist isn\'t in use')
  if (vehicleId && !db.select({ id: vehicles.id }).from(vehicles).where(owned(vehicles, actor.companyId, vehicleId)).get()) fail(404, 'that vehicle doesn\'t exist')
  const id = newId()
  const steps: RunStep[] = parseSteps(checklist.steps).map(step => ({ ...step, result: null, note: '', by: null, at: null }))
  db.insert(workflowRuns).values({
    id, companyId: actor.companyId, workflowId, vehicleId, steps: JSON.stringify(steps), startedBy: actor.id, startedByName: actor.name,
  }).run()
  broadcast(actor.companyId, { type: 'changed', topic: 'checklists', by: actor.id })
  return { id }
}

function openRun(companyId: string, runId: string) {
  const found = runQuery().where(owned(workflowRuns, companyId, runId)).get() ?? fail(404, 'that checklist run is gone')
  if (found.run.completedAt) fail(409, 'that checklist is already finished')
  return { ...found, steps: JSON.parse(found.run.steps) as RunStep[] }
}

export function answerStep(actor: Actor, runId: string, input: { step: number, result: 'pass' | 'fail' | null, note: string }) {
  const { run, name, vehicleName, steps } = openRun(actor.companyId, runId)
  const step = steps[input.step] ?? fail(404, 'no such step')
  if (input.result === 'fail' && !input.note) fail(400, 'say what\'s wrong')
  Object.assign(step, { result: input.result, note: input.note, by: input.result && actor.name, at: input.result && new Date().toISOString() })
  db.update(workflowRuns).set({ steps: JSON.stringify(steps) }).where(eq(workflowRuns.id, runId)).run()
  broadcast(actor.companyId, { type: 'changed', topic: 'checklists', by: actor.id })
  return runView({ ...run, steps: JSON.stringify(steps) }, name, vehicleName)
}

// a step of its own, so a slip on the last answer can still be put right
export function finishRun(actor: Actor, runId: string) {
  const { run, name, vehicleName, steps } = openRun(actor.companyId, runId)
  const left = steps.filter(step => !step.result).length
  if (left > 0) fail(409, left === 1 ? 'one step has no answer yet' : `${left} steps have no answer yet`)
  const completedAt = new Date()
  db.update(workflowRuns).set({ completedAt }).where(eq(workflowRuns.id, runId)).run()
  broadcast(actor.companyId, { type: 'changed', topic: 'checklists', by: actor.id })
  const view = runView({ ...run, completedAt }, name, vehicleName)
  emit(actor.companyId, 'workflow.completed', { id: runId, name, vehicle: vehicleName, failed: view.failed, by: actor.name })
  return view
}
