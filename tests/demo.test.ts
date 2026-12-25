import { afterEach, describe, expect, it, vi } from 'vitest'
import { count, eq } from 'drizzle-orm'
import { db, sqlite } from '../server/db/client'
import { PLANTED, seedCompany } from '../server/db/demoData'
import { companies, shiftChanges, shifts, users } from '../server/db/schema'
import { cleanUp } from '../server/services/cleanup'
import { createDemo, LIFETIME_HOURS, MAX_AT_ONCE } from '../server/services/demo'
import { LIMITS } from '../server/utils/limit'
import { loadRoster } from '../server/services/roster'
import { findConflicts, type Shift } from '../shared/roster'
import { addDays, todayIn, weekStart } from '../shared/time'

afterEach(() => {
  delete process.env.DEMO_MODE
  vi.useRealTimers()
})

const options = (now: Date) => ({ timezone: 'America/Edmonton', now, expiresAt: null, passwordHash: null, domain: `made-${now.getTime()}.example` })

describe('the sample company', () => {
  // whatever day it's opened, the visitor should find the same five problems
  it.each(Array.from({ length: 7 }, (_, i) => addDays('2026-03-02', i)))('has only the planted conflicts when made on %s', (day) => {
    const now = new Date(`${day}T18:30:00Z`)
    const { companyId } = seedCompany(db, options(now))
    const monday = weekStart(day)
    const roster = loadRoster(companyId, addDays(monday, -7), addDays(monday, 13))
    const found = findConflicts(roster.shifts, roster)
    expect(found.map(conflict => conflict.kind).sort()).toEqual([...PLANTED])
    expect(found.every(conflict => conflict.date >= addDays(monday, 7))).toBe(true)
  })

  it('has a history that ends where the roster is', () => {
    const { companyId } = seedCompany(db, options(new Date('2026-04-15T12:00:00Z')))
    const latest = new Map<string, Shift>()
    for (const row of db.select().from(shiftChanges).where(eq(shiftChanges.companyId, companyId)).orderBy(shiftChanges.seq).all()) {
      const before = row.before ? JSON.parse(row.before) as Shift : undefined
      expect(before ? { ...before, version: 0 } : undefined).toEqual(latest.has(row.shiftId) ? { ...latest.get(row.shiftId), version: 0 } : undefined)
      latest.set(row.shiftId, JSON.parse(row.after!) as Shift)
    }
    for (const shift of latest.values()) {
      expect(db.select().from(shifts).where(eq(shifts.id, shift.id)).get()).toMatchObject(shift)
    }
    expect(latest.size).toBeGreaterThan(40)
  })
})

describe('demo mode', () => {
  it('is off unless asked for', () => {
    expect(() => createDemo('UTC')).toThrow('no demo')
  })

  it('has room for more copies than one address can make', () => {
    expect(LIMITS.demo.max * LIFETIME_HOURS * 3600 / LIMITS.demo.seconds).toBeLessThan(MAX_AT_ONCE)
  })

  it('gives each visitor their own company and clears it away after a day', () => {
    process.env.DEMO_MODE = 'true'
    const kept = seedCompany(db, options(new Date()))
    const [one, two] = [createDemo('UTC'), createDemo('UTC')]
    expect(one.companyId).not.toBe(two.companyId)
    db.update(companies).set({ demoExpiresAt: new Date(Date.now() - 1000) }).where(eq(companies.id, one.companyId)).run()
    cleanUp()
    const left = db.select({ id: companies.id }).from(companies).all().map(row => row.id)
    expect([left.includes(one.companyId), left.includes(two.companyId), left.includes(kept.companyId)]).toEqual([false, true, true])
    // nothing of it is left behind in any table
    const tables = sqlite.prepare('SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c ON c.name = \'company_id\' WHERE m.type = \'table\'').pluck().all() as string[]
    expect(tables.length).toBeGreaterThan(20)
    for (const table of tables) expect([table, sqlite.prepare(`SELECT count(*) FROM ${table} WHERE company_id = ?`).pluck().get(one.companyId)]).toEqual([table, 0])
    expect(sqlite.pragma('foreign_key_check')).toEqual([])
  })
})

it('knows what day it is where the company is', () => {
  expect(todayIn('America/Edmonton', new Date('2026-03-02T03:00:00Z'))).toBe('2026-03-01')
  expect(db.select({ n: count() }).from(users).get()!.n).toBeGreaterThan(0)
})
