import { makeResetLink } from '../services/accounts'
import { sqlite } from './client'

// for a server that can't send mail. whoever can run this can already read the database
const email = process.argv[2]?.trim().toLowerCase()
if (!email) throw new Error('say whose: npm run reset-link -- someone@example.com')
const reset = makeResetLink(email)
sqlite.close()
if (!reset) throw new Error(`nobody signs in with ${email}, or their account is switched off`)
// eslint-disable-next-line no-console
console.log(`${reset.url}\nlets ${reset.user.name} choose a new password. works once, within an hour`)
