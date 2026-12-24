import { and, eq, gt, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { companies, passwordResetTokens, users } from '../db/schema'
import { newId, newToken, sha256 } from '../utils/crypto'
import { env } from '../utils/env'
import { fail } from '../utils/fail'
import { endOtherSessions, sessionAge, type SessionUser } from '../utils/session'
import { audit } from './audit'
import { sendMail } from './email'
import { checkCode, hasMfa } from './mfa'
import { checkPassword, hashPassword } from './passwords'

export function createCompany(input: { name: string, email: string, companyName: string, passwordHash: string | null, timezone?: string }) {
  return db.transaction((tx) => {
    const company = tx.insert(companies).values({ id: newId(), name: input.companyName, timezone: input.timezone ?? 'UTC' }).returning().get()
    return tx.insert(users).values({
      id: newId(), email: input.email, name: input.name, passwordHash: input.passwordHash, role: 'admin', companyId: company.id,
    }).returning().get()
  })
}

export function findUserByEmail(email: string) {
  return db.select().from(users).where(eq(users.email, email)).get()
}

export async function register(input: { email: string, password: string, name: string, companyName: string, timezone: string }) {
  if (findUserByEmail(input.email)) fail(409, 'that email address already has an account')
  const passwordHash = await hashPassword(input.password)
  try {
    return createCompany({ ...input, passwordHash })
  } catch (error) {
    // two sign-ups for one address can both pass the check above
    if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') fail(409, 'that email address already has an account')
    throw error
  }
}

export async function checkLogin(email: string, password: string) {
  const user = findUserByEmail(email)
  const ok = await checkPassword(user?.passwordHash, password)
  if (!user || !ok || user.disabledAt) fail(401, 'wrong email or password')
  return user
}

export interface Proof {
  password?: string | undefined
  code?: string | undefined
}

const passwordHashOf = (userId: string) => db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).get()?.hash ?? null

// what reauthenticate() will ask this person for
export function proofFor(userId: string): 'password' | 'code' | 'recent' {
  return passwordHashOf(userId) ? 'password' : hasMfa(userId) ? 'code' : 'recent'
}

const RECENT = 10 * 60_000

// asked again before anything that would let someone at a borrowed keyboard keep the account
export async function reauthenticate(user: SessionUser, proof: Proof) {
  const needed = proofFor(user.id)
  if (needed === 'password') {
    if (!proof.password || !await checkPassword(passwordHashOf(user.id), proof.password)) fail(403, 'that password isn\'t right')
  } else if (needed === 'code') {
    if (!proof.code || !checkCode(user.id, proof.code)) fail(403, 'enter a new code from your authenticator app')
  } else if (sessionAge(user.sessionId) > RECENT) {
    // they only ever sign in through google or microsoft, so that is all there is to ask for
    fail(403, 'sign out and in again first, then do this within ten minutes')
  }
}

export async function changePassword(user: SessionUser, proof: Proof, next: string) {
  await reauthenticate(user, proof)
  db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, user.id)).run()
  endOtherSessions(user.id, user.sessionId)
  audit(user, 'account.password_changed', 'user', user.id)
}

export function renameUser(userId: string, name: string) {
  db.update(users).set({ name }).where(eq(users.id, userId)).run()
}

const RESET_LIFETIME = 60 * 60_000

// a new link takes the place of the one before
export function makeResetLink(email: string) {
  const user = findUserByEmail(email)
  if (!user || user.disabledAt) return null
  const token = newToken()
  db.transaction((tx) => {
    tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id)).run()
    tx.insert(passwordResetTokens).values({
      id: newId(), userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_LIFETIME),
    }).run()
  })
  return { user, url: `${env.appUrl}/reset-password#${token}` }
}

// says nothing about whether the address has an account
export function requestReset(email: string) {
  const reset = makeResetLink(email)
  if (!reset) return
  // not awaited: how long the mail takes would give away that there was one
  void sendMail({
    to: reset.user.email,
    subject: 'reset your syntraq password',
    lines: [`hi ${reset.user.name},`, 'someone asked to reset your password. if it was you, use the link within an hour. if not, ignore this and nothing changes.'],
    link: { label: 'choose a new password', url: reset.url },
  })
}

export async function confirmReset(token: string, password: string) {
  const passwordHash = await hashPassword(password)
  const userId = db.transaction((tx) => {
    const used = tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(and(
      eq(passwordResetTokens.tokenHash, sha256(token)),
      isNull(passwordResetTokens.usedAt),
      gt(passwordResetTokens.expiresAt, new Date()),
    )).returning().get()
    if (used) tx.update(users).set({ passwordHash }).where(eq(users.id, used.userId)).run()
    return used?.userId
  })
  if (!userId) fail(400, 'that link has expired or was already used. ask for a new one')
  endOtherSessions(userId)
}
