import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { databasePath, migrate } from './migrate'
import * as schema from './schema'

export const sqlite = new Database(databasePath())
sqlite.pragma('journal_mode = WAL')
sqlite.pragma('foreign_keys = ON')
sqlite.pragma('busy_timeout = 5000')
migrate(sqlite)

export const db = drizzle(sqlite, { schema })
