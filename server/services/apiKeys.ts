import { verify } from '@node-rs/argon2'
import type { H3Event } from 'h3'
import { getRequestHeader } from 'h3'
import { and, count, desc, eq, gte, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { apiKeys, apiUsageLogs, companies } from '../db/schema'
import { newId, newToken, sameString, sha256 } from '../utils/crypto'
import { fail } from '../utils/fail'
import { clientIp, enforceLimit } from '../utils/limit'
import { log } from '../utils/log'
import type { ApiScope } from '../../shared/events'
import { owned, type Actor } from './actor'
import { audit } from './audit'

export interface ApiCaller {
  keyId: string
  companyId: string
}

type Scopes = Partial<Record<ApiScope, boolean>>

const PREFIX = 'syn_'
const SHOWN = 12
const LEGACY_SHOWN = 8
const MAX_KEYS = 20

// a key is 256 random bits, so there is nothing to guess and a plain hash is enough.
// argon2 on every call only gave strangers a way to keep the cpu busy.
function newKey() {
  const key = PREFIX + newToken()
  return { key, keyHash: sha256(key), keyPrefix: key.slice(0, SHOWN) }
}

async function findKey(raw: string) {
  const byPrefix = (prefix: string) => db.select().from(apiKeys).where(and(eq(apiKeys.keyPrefix, prefix), isNull(apiKeys.revokedAt))).all()
  if (raw.startsWith(PREFIX)) {
    const hash = sha256(raw)
    return byPrefix(raw.slice(0, SHOWN)).find(row => sameString(row.keyHash, hash)) ?? null
  }
  // keys made before v5 were stored with argon2. they are moved over the first time they're used.
  for (const row of byPrefix(raw.slice(0, LEGACY_SHOWN))) {
    if (row.keyHash.startsWith('$argon2') ? await verify(row.keyHash, raw) : sameString(row.keyHash, sha256(raw))) {
      db.update(apiKeys).set({ keyHash: sha256(raw) }).where(eq(apiKeys.id, row.id)).run()
      return row
    }
  }
  return null
}

export async function authenticateApiKey(event: H3Event, scope: ApiScope): Promise<ApiCaller> {
  const raw = /^Bearer (\S{20,200})$/.exec(getRequestHeader(event, 'authorization') ?? '')?.[1]
  if (!raw) fail(401, 'send your api key as "Authorization: Bearer <key>"')
  const row = await findKey(raw)
  if (!row) {
    enforceLimit(event, 'badKey', clientIp(event))
    fail(401, 'that api key isn\'t valid')
  }

  const started = Date.now()
  event.node.res.on('finish', () => {
    try {
      db.insert(apiUsageLogs).values({
        id: newId(), apiKeyId: row.id, companyId: row.companyId, method: event.method, path: event.path.split('?')[0]!,
        statusCode: event.node.res.statusCode, responseTime: Date.now() - started,
      }).run()
      db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id)).run()
    } catch (error) {
      log.warn('api usage not recorded', { reason: (error as Error).message })
    }
  })

  enforceLimit(event, 'apiKey', row.id)
  const company = db.select({ expires: companies.demoExpiresAt }).from(companies).where(eq(companies.id, row.companyId)).get()
  if (company?.expires) fail(403, 'api keys are off in the demo')
  if ((JSON.parse(row.permissions) as Scopes)[scope] !== true) fail(403, `this key can't read ${scope}`)
  return { keyId: row.id, companyId: row.companyId }
}

export function listKeys(companyId: string) {
  return db.select().from(apiKeys).where(and(eq(apiKeys.companyId, companyId), isNull(apiKeys.revokedAt))).orderBy(desc(apiKeys.createdAt)).all()
    .map(({ id, name, keyPrefix, permissions, lastUsedAt, createdAt }) => ({
      id, name, prefix: keyPrefix, lastUsedAt, createdAt,
      scopes: Object.entries(JSON.parse(permissions) as Scopes).filter(([, on]) => on).map(([scope]) => scope),
    }))
}

export function createKey(actor: Actor, name: string, scopes: ApiScope[]) {
  if (listKeys(actor.companyId).length >= MAX_KEYS) fail(409, `a company can have ${MAX_KEYS} keys`)
  const { key, ...stored } = newKey()
  const id = newId()
  db.insert(apiKeys).values({
    id, companyId: actor.companyId, name, ...stored, permissions: JSON.stringify(Object.fromEntries(scopes.map(scope => [scope, true]))),
  }).run()
  audit(actor, 'api_key.created', 'api_key', id, { name, scopes })
  return { id, key }
}

export function rotateKey(actor: Actor, id: string) {
  const { key, ...stored } = newKey()
  const { changes } = db.update(apiKeys).set(stored).where(and(owned(apiKeys, actor.companyId, id), isNull(apiKeys.revokedAt))).run()
  if (!changes) fail(404, 'no such key')
  audit(actor, 'api_key.rotated', 'api_key', id)
  return { id, key }
}

export function revokeKey(actor: Actor, id: string) {
  const { changes } = db.update(apiKeys).set({ revokedAt: new Date() }).where(and(owned(apiKeys, actor.companyId, id), isNull(apiKeys.revokedAt))).run()
  if (!changes) fail(404, 'no such key')
  audit(actor, 'api_key.revoked', 'api_key', id)
}

export function apiUsage(companyId: string, hours = 24) {
  const since = new Date(Date.now() - hours * 3_600_000)
  const inWindow = and(eq(apiUsageLogs.companyId, companyId), gte(apiUsageLogs.createdAt, since))
  const byKey = db.select({ keyId: apiKeys.id, name: apiKeys.name, calls: count() }).from(apiUsageLogs)
    .innerJoin(apiKeys, eq(apiKeys.id, apiUsageLogs.apiKeyId)).where(inWindow).groupBy(apiKeys.id).orderBy(desc(count())).all()
  const recent = db.select({
    keyName: apiKeys.name, path: apiUsageLogs.path, statusCode: apiUsageLogs.statusCode, responseTime: apiUsageLogs.responseTime, createdAt: apiUsageLogs.createdAt,
  }).from(apiUsageLogs).innerJoin(apiKeys, eq(apiKeys.id, apiUsageLogs.apiKeyId))
    .where(inWindow).orderBy(desc(apiUsageLogs.createdAt)).limit(25).all()
  const failed = db.select({ n: count() }).from(apiUsageLogs).where(and(inWindow, gte(apiUsageLogs.statusCode, 400))).get()!.n
  return { total: byKey.reduce((sum, key) => sum + key.calls, 0), failed, byKey, recent }
}
