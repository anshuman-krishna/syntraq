import { and, eq, or, sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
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
  // not LIKE, where % and _ would match anything
  const has = (column: AnySQLiteColumn) => sql`instr(lower(${column}), lower(${term})) > 0`
  const crew = db.select().from(employees)
    .where(and(eq(employees.companyId, companyId), has(employees.name))).limit(PER_TYPE).all()
  const fleet = db.select().from(vehicles)
    .where(and(eq(vehicles.companyId, companyId), or(has(vehicles.name), has(vehicles.plate)))).limit(PER_TYPE).all()
  const lists = db.select().from(workflows)
    .where(and(eq(workflows.companyId, companyId), has(workflows.name))).limit(PER_TYPE).all()
  return [
    ...crew.map(row => ({ type: 'crew' as const, id: row.id, label: row.name, detail: row.role })),
    ...fleet.map(row => ({ type: 'vehicle' as const, id: row.id, label: row.name, detail: row.plate })),
    ...lists.map(row => ({ type: 'checklist' as const, id: row.id, label: row.name, detail: row.status })),
  ]
}
