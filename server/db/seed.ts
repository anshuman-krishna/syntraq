import { count } from 'drizzle-orm'
import { hashPassword } from '../services/passwords'
import { db, sqlite } from './client'
import { seedCompany } from './demoData'
import { users } from './schema'

// fills an empty database with the sample company, for local use
const PASSWORD = 'harrow-creek-demo'

if (process.env.NODE_ENV === 'production') throw new Error('the seed creates accounts with a known password. it won\'t run in production')
if (db.select({ n: count() }).from(users).get()!.n > 0) throw new Error('the database already has people in it. point DATABASE_URL at a new file')

seedCompany(db, {
  timezone: process.env.SEED_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone,
  now: new Date(),
  expiresAt: null,
  email: person => `${person}@harrowcreek.example`,
  passwordHash: await hashPassword(PASSWORD),
})
sqlite.close()
// eslint-disable-next-line no-console
console.log(`sign in as dana (admin), hana (manager) or marcus (operator) @harrowcreek.example with "${PASSWORD}"`)
