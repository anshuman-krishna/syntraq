import { and, count, desc, eq, gt, isNull, ne } from 'drizzle-orm'
import { db } from '../db/client'
import { companies, invites, users } from '../db/schema'
import { newId, newToken, sha256 } from '../utils/crypto'
import { env } from '../utils/env'
import { fail } from '../utils/fail'
import { endOtherSessions } from '../utils/session'
import type { UserRole } from '../../shared/access'
import { findUserByEmail } from './accounts'
import { owned, type Actor } from './actor'
import { audit } from './audit'
import { sendMail } from './email'
import { hashPassword } from './passwords'
import { requireRoom } from './plans'

const INVITE_DAYS = 7

export function listTeam(companyId: string) {
  return db.select({ id: users.id, name: users.name, email: users.email, role: users.role, disabledAt: users.disabledAt, createdAt: users.createdAt })
    .from(users).where(eq(users.companyId, companyId)).orderBy(users.name).all()
}

export function listInvites(companyId: string) {
  return db.select({ id: invites.id, email: invites.email, role: invites.role, expiresAt: invites.expiresAt })
    .from(invites).where(and(eq(invites.companyId, companyId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
    .orderBy(desc(invites.createdAt)).all()
}

export async function invite(actor: Actor & { companyName: string }, email: string, role: UserRole) {
  requireRoom(actor.companyId, 'users')
  const token = newToken()
  const row = db.transaction((tx) => {
    tx.delete(invites).where(and(eq(invites.companyId, actor.companyId), eq(invites.email, email), isNull(invites.acceptedAt))).run()
    return tx.insert(invites).values({
      id: newId(), companyId: actor.companyId, email, role, tokenHash: sha256(token), invitedBy: actor.id,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    }).returning().get()
  })
  audit(actor, 'team.invited', 'invite', row.id, { email, role })
  // after the hash so the token stays out of server logs and referrers
  const link = `${env.appUrl}/join#${token}`
  const sent = await sendMail({
    to: email,
    subject: `${actor.name} invited you to ${actor.companyName} on syntraq`,
    lines: [`${actor.name} added you to ${actor.companyName}'s roster. the link works for ${INVITE_DAYS} days.`],
    link: { label: 'set up your sign-in', url: link },
  })
  return { id: row.id, link, sent }
}

export function removeInvite(actor: Actor, id: string) {
  const { changes } = db.delete(invites).where(and(owned(invites, actor.companyId, id), isNull(invites.acceptedAt))).run()
  if (!changes) fail(404, 'that invite is gone')
  audit(actor, 'team.invite_removed', 'invite', id)
}

export function findInvite(token: string) {
  const row = db.select({ invite: invites, companyName: companies.name }).from(invites)
    .innerJoin(companies, eq(companies.id, invites.companyId))
    .where(and(eq(invites.tokenHash, sha256(token)), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date()))).get()
  if (!row) fail(404, 'that invite has expired or was already used')
  return row
}

export async function acceptInvite(token: string, name: string, password: string) {
  const { invite: found } = findInvite(token)
  if (findUserByEmail(found.email)) fail(409, `${found.email} already has an account, and an account belongs to one company`)
  const passwordHash = await hashPassword(password)
  const user = db.transaction((tx) => {
    const claimed = tx.update(invites).set({ acceptedAt: new Date() })
      .where(and(eq(invites.id, found.id), isNull(invites.acceptedAt))).run()
    if (!claimed.changes) fail(404, 'that invite has expired or was already used')
    return tx.insert(users).values({ id: newId(), email: found.email, name, passwordHash, role: found.role, companyId: found.companyId }).returning().get()
  })
  audit(user, 'team.joined', 'user', user.id)
  return user
}

export function updateMember(actor: Actor, id: string, change: { role?: UserRole | undefined, disabled?: boolean | undefined }) {
  const member = db.select().from(users).where(owned(users, actor.companyId, id)).get()
  if (!member) fail(404, 'no such person on the team')
  const losesAdmin = member.role === 'admin' && !member.disabledAt && (change.disabled === true || (change.role && change.role !== 'admin'))
  if (losesAdmin) {
    const others = db.select({ n: count() }).from(users)
      .where(and(eq(users.companyId, actor.companyId), eq(users.role, 'admin'), isNull(users.disabledAt), ne(users.id, id))).get()!.n
    if (others === 0) fail(409, 'someone has to stay an admin')
  }
  if (change.disabled === false && member.disabledAt) requireRoom(actor.companyId, 'users')
  db.update(users).set({
    role: change.role ?? member.role,
    disabledAt: change.disabled === undefined ? member.disabledAt : change.disabled ? new Date() : null,
  }).where(owned(users, actor.companyId, id)).run()
  if (change.disabled) endOtherSessions(id)
  audit(actor, 'team.changed', 'user', id, { ...change })
}
