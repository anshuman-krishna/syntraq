import { and, eq, like, or } from 'drizzle-orm'
import { db } from '../db/client'
import { employees, vehicles, workflows } from '../db/schema'

export interface SearchResult {
  type: 'crew' | 'vehicle' | 'checklist'
  id: string
  label: string
  detail: string
}

const PER_TYPE = 5

export function search(companyId: string, query: string): SearchResult[] {
  const term = query.trim()
  if (term.length < 2) return []
  // % and _ are wildcards in LIKE
  const pattern = `%${term.replace(/[%_]/g, '')}%`
  const crew = db.select().from(employees)
    .where(and(eq(employees.companyId, companyId), like(employees.name, pattern))).limit(PER_TYPE).all()
  const fleet = db.select().from(vehicles)
    .where(and(eq(vehicles.companyId, companyId), or(like(vehicles.name, pattern), like(vehicles.plate, pattern)))).limit(PER_TYPE).all()
  const lists = db.select().from(workflows)
    .where(and(eq(workflows.companyId, companyId), like(workflows.name, pattern))).limit(PER_TYPE).all()
  return [
    ...crew.map(row => ({ type: 'crew' as const, id: row.id, label: row.name, detail: row.role })),
    ...fleet.map(row => ({ type: 'vehicle' as const, id: row.id, label: row.name, detail: row.plate })),
    ...lists.map(row => ({ type: 'checklist' as const, id: row.id, label: row.name, detail: row.status })),
  ]
}
