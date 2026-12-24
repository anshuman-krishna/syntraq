import type { H3Event } from 'h3'
import { deleteCookie, getCookie, getRequestHeader, setCookie } from 'h3'
import { and, desc, eq, gt, lt, ne } from 'drizzle-orm'
import { db } from '../db/client'
import { companies, sessions, users } from '../db/schema'
import { closeStreams } from '../services/live'
import { newToken, sha256 } from './crypto'
import { env } from './env'
import { fail } from './fail'
import type { UserRole } from '../../shared/access'

const DAY = 86_400_000
const LIFETIME = 30 * DAY

export interface SessionUser {
  id: string
  email: string
  name: string
  role: UserRole
  companyId: string
  companyName: string
  timezone: string
  demo: boolean
  sessionId: string
}

// the __Host- prefix makes browsers refuse the cookie unless it is secure and bound to
// this exact host, but it can't be used over plain http in development
const cookieName = () => env.https ? '__Host-syntraq' : 'syntraq'

function cookieOptions() {
  return { httpOnly: true, secure: env.https, sameSite: 'lax', path: '/' } as const
}

export function startSession(event: H3Event, userId: string) {
  // a browser that signs in again shouldn't leave its old session behind
  endSession(event)
  const token = newToken()
  db.insert(sessions).values({
    id: sha256(token),
    userId,
    userAgent: getRequestHeader(event, 'user-agent')?.slice(0, 300) ?? null,
    expiresAt: new Date(Date.now() + LIFETIME),
  }).run()
  setCookie(event, cookieName(), token, { ...cookieOptions(), maxAge: LIFETIME / 1000 })
}

export function endSession(event: H3Event) {
  const token = getCookie(event, cookieName())
  if (!token) return
  const id = sha256(token)
  db.delete(sessions).where(eq(sessions.id, id)).run()
  closeStreams(stream => stream.sessionId === id)
  deleteCookie(event, cookieName(), cookieOptions())
}

export function sessionUser(sessionId: string): SessionUser | null {
  const now = new Date()
  const row = db.select({ session: sessions, user: users, company: companies })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(companies, eq(companies.id, users.companyId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, now)))
    .get()
  if (!row || row.user.disabledAt) return null
  if (row.company.demoExpiresAt && row.company.demoExpiresAt < now) return null
  return {
    id: row.user.id,
    email: row.user.email,
    name: row.user.name,
    role: row.user.role,
    companyId: row.company.id,
    companyName: row.company.name,
    timezone: row.company.timezone,
    demo: row.company.demoExpiresAt !== null,
    sessionId,
  }
}

export function getUser(event: H3Event): SessionUser | null {
  if (event.context.user !== undefined) return event.context.user
  const token = getCookie(event, cookieName())
  const user = token ? sessionUser(sha256(token)) : null
  if (user && token) {
    const session = db.select({ expiresAt: sessions.expiresAt }).from(sessions).where(eq(sessions.id, user.sessionId)).get()
    if (session && session.expiresAt.getTime() - Date.now() < LIFETIME / 2) {
      db.update(sessions).set({ expiresAt: new Date(Date.now() + LIFETIME) }).where(eq(sessions.id, user.sessionId)).run()
      setCookie(event, cookieName(), token, { ...cookieOptions(), maxAge: LIFETIME / 1000 })
    }
  }
  event.context.user = user
  return user
}

export function listSessions(user: SessionUser) {
  return db.select().from(sessions).where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.createdAt)).all()
    .map(({ id, userAgent, createdAt }) => ({ id, userAgent, createdAt, current: id === user.sessionId }))
}

export function sessionAge(id: string): number {
  const row = db.select({ createdAt: sessions.createdAt }).from(sessions).where(eq(sessions.id, id)).get()
  return row ? Date.now() - row.createdAt.getTime() : Infinity
}

export function endSessionById(userId: string, id: string) {
  const { changes } = db.delete(sessions).where(and(eq(sessions.id, id), eq(sessions.userId, userId))).run()
  if (!changes) fail(404, 'that session has already ended')
  closeStreams(stream => stream.sessionId === id)
}

export function endOtherSessions(userId: string, keep?: string) {
  db.delete(sessions).where(and(eq(sessions.userId, userId), keep ? ne(sessions.id, keep) : undefined)).run()
  closeStreams(stream => stream.userId === userId && stream.sessionId !== keep)
}

export function deleteExpiredSessions() {
  db.delete(sessions).where(lt(sessions.expiresAt, new Date())).run()
}

declare module 'h3' {
  interface H3EventContext {
    user?: SessionUser | null
    requestId?: string
    nonce?: string
  }
}
