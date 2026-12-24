import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from './env'

export function newId(): string {
  return randomBytes(12).toString('hex')
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export const SEALED = 'v1.'
const DEV_SECRET = 'only-for-local-development'

export function appSecret(): string {
  const secret = process.env.AUTH_SECRET || ''
  if (secret.length >= 32) return secret
  if (env.production) throw new Error('AUTH_SECRET has to be set to at least 32 characters. try: openssl rand -hex 32')
  return secret || DEV_SECRET
}

// authenticator and webhook secrets have to be readable by the server, so they're
// encrypted at rest instead of hashed
export function seal(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(appSecret()).digest(), iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return SEALED + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

export class UnreadableSecret extends Error {
  constructor() {
    super('its secret was stored with another AUTH_SECRET and can\'t be read')
  }
}

export function unseal(stored: string): string {
  // a row from v1 that hasn't been through a production start yet
  if (!stored.startsWith(SEALED)) return stored
  const raw = Buffer.from(stored.slice(SEALED.length), 'base64url')
  const decipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(appSecret()).digest(), raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  try {
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    throw new UnreadableSecret()
  }
}
