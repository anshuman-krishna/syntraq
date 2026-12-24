import { createHmac, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { deleteCookie, getCookie, setCookie } from 'h3'
import { and, eq, gt, isNotNull } from 'drizzle-orm'
import { db } from '../db/client'
import { loginChallenges, userTotp } from '../db/schema'
import { newToken, sameString, seal, sha256, unseal } from '../utils/crypto'
import { env } from '../utils/env'
import { fail } from '../utils/fail'
import { takeLimit } from '../utils/limit'

// rfc 6238: 30 second steps, 6 digits, sha-1, which is what authenticator apps assume
const STEP = 30
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function toBase32(bytes: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out
}

export function fromBase32(text: string): Buffer {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of text.toUpperCase().replace(/[\s=]/g, '')) {
    const index = ALPHABET.indexOf(char)
    if (index < 0) throw new Error('not base32')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function totp(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', secret).update(counter).digest()
  const offset = mac.at(-1)! & 0x0f
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

const record = (userId: string) => db.select().from(userTotp).where(eq(userTotp.userId, userId)).get()

// the step a code belongs to, allowing one either side for clocks that drift
function matchStep(secret: string, code: string): number | null {
  const key = fromBase32(unseal(secret))
  const now = Math.floor(Date.now() / 1000 / STEP)
  return [now, now - 1, now + 1].find(step => sameString(totp(key, step), code)) ?? null
}

const hashRecovery = (code: string) => sha256(code.toLowerCase().replace(/[^a-z0-9]/g, ''))

export function hasMfa(userId: string): boolean {
  return Boolean(db.select({ id: userTotp.userId }).from(userTotp).where(and(eq(userTotp.userId, userId), isNotNull(userTotp.verifiedAt))).get())
}

export function mfaStatus(userId: string) {
  const row = record(userId)
  return {
    enabled: Boolean(row?.verifiedAt),
    recoveryCodesLeft: row?.verifiedAt ? (row.recoveryCodesHash ?? '').split(',').filter(Boolean).length : 0,
  }
}

export function beginMfa(userId: string, email: string) {
  // starting over on an account that already has it would switch it off without a code
  if (hasMfa(userId)) fail(409, 'two-step sign-in is already on. turn it off first to move it to another device')
  const secret = toBase32(randomBytes(20))
  db.insert(userTotp).values({ userId, secret: seal(secret) })
    .onConflictDoUpdate({ target: userTotp.userId, set: { secret: seal(secret), verifiedAt: null, recoveryCodesHash: null, lastUsedStep: null } })
    .run()
  return { secret, url: `otpauth://totp/${encodeURIComponent(`syntraq:${email}`)}?secret=${secret}&issuer=syntraq` }
}

export function confirmMfa(userId: string, code: string): string[] {
  const row = record(userId)
  if (!row || row.verifiedAt) fail(409, 'start setting it up again')
  const step = matchStep(row.secret, code)
  if (step === null) fail(400, 'that code doesn\'t match. check the clock on your phone')
  const codes = Array.from({ length: 10 }, () => randomBytes(8).toString('hex').match(/.{4}/g)!.join('-'))
  db.update(userTotp)
    .set({ verifiedAt: new Date(), lastUsedStep: step, recoveryCodesHash: codes.map(hashRecovery).join(',') })
    .where(eq(userTotp.userId, userId)).run()
  return codes
}

// true once per code: an authenticator code can't be replayed and a recovery code is spent
export function checkCode(userId: string, input: string): boolean {
  const row = record(userId)
  if (!row?.verifiedAt) return false
  const code = input.replace(/\s/g, '')

  if (/^\d{6}$/.test(code)) {
    const step = matchStep(row.secret, code)
    if (step === null || step <= (row.lastUsedStep ?? 0)) return false
    db.update(userTotp).set({ lastUsedStep: step }).where(eq(userTotp.userId, userId)).run()
    return true
  }

  const hashes = (row.recoveryCodesHash ?? '').split(',').filter(Boolean)
  const target = hashRecovery(code)
  const left = hashes.filter(hash => !sameString(hash, target))
  if (left.length === hashes.length) return false
  db.update(userTotp).set({ recoveryCodesHash: left.join(',') }).where(eq(userTotp.userId, userId)).run()
  return true
}

export function removeMfa(userId: string) {
  db.delete(userTotp).where(eq(userTotp.userId, userId)).run()
}

// between the password and the code there is no session yet, only this short-lived marker

const COOKIE = 'syntraq_mfa'
const CHALLENGE_SECONDS = 600
const MAX_ATTEMPTS = 5

export function startChallenge(event: H3Event, userId: string) {
  const token = newToken()
  db.insert(loginChallenges).values({ id: sha256(token), userId, expiresAt: new Date(Date.now() + CHALLENGE_SECONDS * 1000) }).run()
  setCookie(event, COOKIE, token, { httpOnly: true, secure: env.https, sameSite: 'lax', path: '/api/auth', maxAge: CHALLENGE_SECONDS })
}

export function answerChallenge(event: H3Event, code: string): string {
  const token = getCookie(event, COOKIE)
  const id = token ? sha256(token) : ''
  const challenge = db.select().from(loginChallenges)
    .where(and(eq(loginChallenges.id, id), gt(loginChallenges.expiresAt, new Date()))).get()
  if (!challenge) fail(401, 'that took too long. sign in again')

  // counted per person as well, or signing in again would buy five more guesses
  if (challenge.attempts >= MAX_ATTEMPTS || !takeLimit('account', `mfa:${challenge.userId}`).ok) {
    db.delete(loginChallenges).where(eq(loginChallenges.id, id)).run()
    fail(429, 'too many wrong codes. wait a while and sign in again')
  }
  if (!checkCode(challenge.userId, code)) {
    db.update(loginChallenges).set({ attempts: challenge.attempts + 1 }).where(eq(loginChallenges.id, id)).run()
    fail(401, 'that code doesn\'t match')
  }
  db.delete(loginChallenges).where(eq(loginChallenges.id, id)).run()
  deleteCookie(event, COOKIE, { path: '/api/auth' })
  return challenge.userId
}
