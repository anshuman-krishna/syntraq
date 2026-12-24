import { and, eq, type SQL } from 'drizzle-orm'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'

// the signed-in person a change is made for. a SessionUser is one.
export interface Actor {
  id: string
  name: string
  companyId: string
}

// every lookup by id goes through this, so an id from another company finds nothing
export function owned(table: { id: SQLiteColumn, companyId: SQLiteColumn }, companyId: string, id: string): SQL {
  return and(eq(table.id, id), eq(table.companyId, companyId))!
}
