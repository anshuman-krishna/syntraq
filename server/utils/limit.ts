import { isIP } from 'node:net'
import type { H3Event } from 'h3'
import { getRequestHeader, setResponseHeader } from 'h3'
import { env } from './env'
import { fail } from './fail'
import { log } from './log'

// counters live in this process. with more than one instance each keeps its own count.
const windows = new Map<string, { count: number, resetAt: number }>()

export interface Limit {
  max: number
  seconds: number
}

export const LIMITS = {
  // a whole office shares one address, so people are counted one by one. what an address has
  // is a ceiling, against floods
  address: { max: 3000, seconds: 60 },
  person: { max: 300, seconds: 60 },
  visitor: { max: 300, seconds: 60 },
  signIn: { max: 20, seconds: 15 * 60 },
  account: { max: 10, seconds: 15 * 60 },
  register: { max: 10, seconds: 60 * 60 },
  email: { max: 5, seconds: 60 * 60 },
  apiKey: { max: 300, seconds: 60 },
  badKey: { max: 30, seconds: 60 },
  outbound: { max: 20, seconds: 60 },
  assistant: { max: 30, seconds: 60 * 60 },
  demo: { max: 20, seconds: 60 * 60 },
  clientError: { max: 20, seconds: 60 },
} as const satisfies Record<string, Limit>

export type LimitName = keyof typeof LIMITS

function current(name: LimitName, key: string) {
  const now = Date.now()
  const id = `${name}:${key}`
  let window = windows.get(id)
  if (!window || window.resetAt <= now) {
    if (windows.size > 50_000) {
      for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k)
    }
    window = { count: 0, resetAt: now + LIMITS[name].seconds * 1000 }
    windows.set(id, window)
  }
  return window
}

export function takeLimit(name: LimitName, key: string): { ok: boolean, retryAfter: number } {
  const window = current(name, key)
  window.count++
  return { ok: window.count <= LIMITS[name].max, retryAfter: Math.ceil((window.resetAt - Date.now()) / 1000) }
}

export function enforceLimit(event: H3Event, name: LimitName, key: string) {
  const { ok, retryAfter } = takeLimit(name, key)
  if (ok) return
  setResponseHeader(event, 'Retry-After', retryAfter)
  fail(429, `too many requests. try again in ${retryAfter < 90 ? `${retryAfter} seconds` : `${Math.ceil(retryAfter / 60)} minutes`}`)
}

export function clearLimit(name: LimitName, key: string) {
  windows.delete(`${name}:${key}`)
}

export function resetLimits() {
  windows.clear()
}

// one ipv6 connection comes with a whole /64 to pick addresses from, so that is what counts
export function networkOf(address: string): string {
  if (isIP(address) !== 6) return address
  if (/^::ffff:[\d.]+$/i.test(address)) return address.slice(7)
  const [left = [], right = []] = address.split('::').map(half => half.split(':').filter(Boolean))
  const groups = [...left, ...Array.from({ length: 8 - left.length - right.length }, () => '0'), ...right]
  return `${groups.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(':')}::/64`
}

let warned = false

// x-forwarded-for is written by whoever sends the request, so only the entries added by
// proxies we were told about count
export function clientIp(event: H3Event): string {
  const direct = event.node.req.socket?.remoteAddress ?? 'unknown'
  const forwarded = getRequestHeader(event, 'x-forwarded-for')
  if (env.trustedProxies < 1) {
    // nuxt's development server is a proxy too
    if (forwarded && !warned && env.production) {
      warned = true
      log.warn('requests carry x-forwarded-for but TRUSTED_PROXIES is 0. behind a proxy, that puts every visitor under one rate limit')
    }
    return networkOf(direct)
  }
  const hops = (forwarded ?? '').split(',').map(hop => hop.trim()).filter(Boolean)
  return networkOf(hops.at(-env.trustedProxies) ?? direct)
}
