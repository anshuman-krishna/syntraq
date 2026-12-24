import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import Database from 'better-sqlite3'

// v1 tables for features that no longer exist. a fresh install has them empty and
// loses them; a database that has rows in them keeps them.
const RETIRED = ['replay_events', 'replay_sessions', 'behavior_events', 'onboarding_progress', 'escalations']

function migrationsDir(): string {
  const candidates = [
    process.env.MIGRATIONS_DIR,
    // nuxt.config copies the folder next to the built server
    process.argv[1] && join(dirname(process.argv[1]), 'migrations'),
    resolve('server/db/migrations'),
  ]
  const found = candidates.find(dir => dir && existsSync(join(dir, '0001_v1_tables.sql')))
  if (!found) throw new Error('could not find the migrations folder')
  return found
}

export function databasePath(): string {
  const raw = process.env.DATABASE_URL || 'file:./db.sqlite'
  return raw.startsWith('file:') ? raw.slice('file:'.length) : raw
}

// rows that point at something that isn't there, counted by where they are
function dangling(sqlite: Database.Database): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { table, parent } of sqlite.pragma('foreign_key_check') as { table: string, parent: string }[]) {
    const where = `${table} without their ${parent}`
    counts.set(where, (counts.get(where) ?? 0) + 1)
  }
  return counts
}

export function migrate(sqlite: Database.Database): string[] {
  sqlite.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)')
  const applied = new Set(
    sqlite.prepare<[], { name: string }>('SELECT name FROM schema_migrations').all().map(row => row.name),
  )
  const dir = migrationsDir()
  const pending = readdirSync(dir).filter(file => file.endsWith('.sql') && !applied.has(file)).sort()
  if (pending.length === 0) return []

  // some may be there already, from rows deleted by hand. that's no reason not to start
  const before = dangling(sqlite)
  // table copies drop a table other tables point at, which needs the check off.
  // sqlite ignores this pragma inside a transaction, so it goes around the outside.
  sqlite.pragma('foreign_keys = OFF')
  try {
    sqlite.transaction(() => {
      for (const file of pending) {
        sqlite.exec(readFileSync(join(dir, file), 'utf8'))
        sqlite.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, Date.now())
      }
      for (const table of RETIRED) {
        const exists = sqlite.prepare('SELECT 1 FROM sqlite_master WHERE type = \'table\' AND name = ?').get(table)
        if (exists && !sqlite.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get()) sqlite.exec(`DROP TABLE ${table}`)
      }
      for (const [where, count] of dangling(sqlite)) {
        if (count > (before.get(where) ?? 0)) throw new Error(`the migration would leave ${where}, so nothing was changed`)
      }
    }).exclusive()
  } finally {
    sqlite.pragma('foreign_keys = ON')
  }
  return pending
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[1].endsWith('migrate.ts')) {
  const sqlite = new Database(databasePath())
  const applied = migrate(sqlite)
  // eslint-disable-next-line no-console
  console.log(applied.length ? `applied ${applied.join(', ')}` : 'already up to date')
  sqlite.close()
}
