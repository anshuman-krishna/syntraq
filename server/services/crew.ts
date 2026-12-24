import { asc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { employees } from '../db/schema'
import { newId } from '../utils/crypto'
import { fail } from '../utils/fail'
import type { CrewRole } from '../../shared/roster'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import { emit } from './events'
import { broadcast } from './live'
import { requireRoom } from './plans'

interface CrewInput {
  name: string
  role: CrewRole
  email: string
  phone: string
  hireDate: string
  status: 'active' | 'inactive'
}

export function listCrew(companyId: string, withContact: boolean) {
  return db.select().from(employees).where(eq(employees.companyId, companyId)).orderBy(asc(employees.name)).all()
    .map(({ id, name, role, status, email, phone, hireDate }) =>
      ({ id, name, role, status, ...(withContact ? { email, phone, hireDate } : {}) }))
}

export function saveCrew(actor: Actor, input: CrewInput, id?: string) {
  const existing = id ? db.select().from(employees).where(owned(employees, actor.companyId, id)).get() ?? fail(404, 'that crew member doesn\'t exist') : null
  if (input.status === 'active' && existing?.status !== 'active') requireRoom(actor.companyId, 'crew')
  const savedId = existing?.id ?? newId()
  if (existing) db.update(employees).set(input).where(eq(employees.id, existing.id)).run()
  else db.insert(employees).values({ ...input, id: savedId, companyId: actor.companyId }).run()
  audit(actor, existing ? 'crew.updated' : 'crew.added', 'employee', savedId, { name: input.name })
  broadcast(actor.companyId, { type: 'changed', topic: 'crew', by: actor.id })
  emit(actor.companyId, existing ? 'employee.updated' : 'employee.created', { id: savedId, name: input.name, role: input.role, status: input.status })
  return { id: savedId }
}
