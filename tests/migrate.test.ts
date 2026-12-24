import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core'
import { expect, it, vi } from 'vitest'
import { migrate } from '../server/db/migrate'
import * as schema from '../server/db/schema'
import { EVENT_TYPES } from '../shared/events'

// tests/v1.sql is the schema of a database that main's own setup steps produced, plus a
// row or two per table
function v1Database() {
  const sqlite = new Database(':memory:')
  sqlite.exec(readFileSync('tests/v1.sql', 'utf8'))
  sqlite.pragma('foreign_keys = ON')
  return sqlite
}

const columnsOf = (sqlite: Database.Database, table: string) =>
  (sqlite.pragma(`table_info(${table})`) as { name: string, notnull: number, pk: number }[]).map(column => `${column.name}${column.notnull && !column.pk ? '!' : ''}`).sort()

it('brings a v1 database up to date without losing anything', () => {
  const sqlite = v1Database()
  const before = Object.fromEntries((sqlite.prepare('SELECT name FROM sqlite_master WHERE type = \'table\'').pluck().all() as string[])
    .map(name => [name, sqlite.prepare(`SELECT count(*) FROM ${name}`).pluck().get()]))
  expect(migrate(sqlite)).toEqual(['0001_v1_tables.sql', '0002_v5.sql', '0003_saved_view_filters.sql', '0004_retired_events.sql'])
  expect(migrate(sqlite)).toEqual([])

  for (const name of ['companies', 'users', 'employees', 'vehicles', 'shifts', 'workflows', 'messages', 'api_keys', 'api_usage_logs', 'saved_views', 'webhooks', 'automations']) {
    expect([name, sqlite.prepare(`SELECT count(*) FROM ${name}`).pluck().get()]).toEqual([name, before[name]])
  }
  // the recordings are no longer used, but they're someone's data. empty tables just go.
  expect(sqlite.prepare('SELECT count(*) FROM replay_sessions').pluck().get()).toBe(1)
  expect(sqlite.prepare('SELECT 1 FROM sqlite_master WHERE name = \'onboarding_progress\'').get()).toBeUndefined()

  const db = drizzle(sqlite, { schema })
  expect(db.select().from(schema.users).get()).toMatchObject({ email: 'sarah@example.com', role: 'admin', passwordHash: 'hash', disabledAt: null })
  expect(db.select().from(schema.shifts).get()).toMatchObject({ startTime: '06:00', version: 1 })
  expect(db.select().from(schema.savedViews).all().map(view => JSON.parse(view.filters) as unknown)).toEqual([{ search: 'mi', role: 'driver', status: 'active' }, {}])
  expect(db.select().from(schema.webhooks).all().map(hook => [hook.id, JSON.parse(hook.eventTypes) as unknown, hook.active]))
    .toEqual([['wh1', ['shift.created'], true], ['wh2', EVENT_TYPES, true], ['wh3', [], false]])
  expect(db.select().from(schema.automations).all().map(rule => [rule.id, rule.active])).toEqual([['a1', true], ['a2', false], ['a3', false]])
  expect(sqlite.pragma('foreign_key_check')).toEqual([])
  expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
})

// v1 couldn't delete a key that had been used, so some were deleted by hand
it('isn\'t stopped by rows that already pointed at nothing', () => {
  const sqlite = v1Database()
  sqlite.pragma('foreign_keys = OFF')
  sqlite.exec('DELETE FROM api_keys')
  sqlite.pragma('foreign_keys = ON')
  expect(migrate(sqlite)).toHaveLength(4)
  expect(sqlite.prepare('SELECT count(*) FROM api_usage_logs').pluck().get()).toBe(1)
})

it.each([
  ['fails', 'SELECT * FROM nowhere', 'no such table'],
  ['would lose what other rows point at', 'DELETE FROM employees', 'shifts'],
])('changes nothing when one of the files %s', (_, sql, reason) => {
  const dir = mkdtempSync(join(tmpdir(), 'syntraq-migrations-'))
  cpSync('server/db/migrations', dir, { recursive: true })
  writeFileSync(join(dir, '0099_bad.sql'), sql)
  vi.stubEnv('MIGRATIONS_DIR', dir)
  const sqlite = v1Database()
  const dump = () => (sqlite.prepare('SELECT name, sql FROM sqlite_master WHERE name NOT LIKE \'%schema_migrations%\' ORDER BY name').all() as { name: string, sql: string | null }[])
    .map(({ name, sql: made }) => [name, made, made?.startsWith('CREATE TABLE') ? sqlite.prepare(`SELECT * FROM "${name}"`).all() : null])
  const before = dump()
  try {
    expect(() => migrate(sqlite)).toThrow(reason)
  } finally {
    vi.unstubAllEnvs()
  }
  expect(dump()).toEqual(before)
  // the next start picks up where it was
  expect(migrate(sqlite)).toHaveLength(4)
})

it.each(['a new database', 'a v1 database'])('leaves %s with the columns the schema expects', (kind) => {
  const sqlite = kind === 'a new database' ? new Database(':memory:') : v1Database()
  migrate(sqlite)
  for (const table of Object.values(schema) as SQLiteTable[]) {
    const { name, columns } = getTableConfig(table)
    // main made some tables by hand and some with drizzle-kit, which differ in how they mark a primary key
    const expected = columns.map(column => `${column.name}${column.notNull && !column.primary ? '!' : ''}`).sort()
    expect([name, columnsOf(sqlite, name)]).toEqual([name, expected])
  }
})
