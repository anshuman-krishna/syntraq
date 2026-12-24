import { lookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { env } from './env'

// addresses a webhook must never reach: the server itself, its private network, cloud
// metadata services, and ranges that aren't unicast internet hosts
const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, bits, 'ipv4')

// only 2000::/3 is handed out for public hosts. these parts of it aren't public either,
// or carry an ipv4 address inside them.
const publicV6 = new BlockList()
publicV6.addSubnet('2000::', 3, 'ipv6')
const blockedV6 = new BlockList()
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  blockedV6.addSubnet(net, bits, 'ipv6')
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  if (family === 6) return publicV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6')
  return false
}

export class BlockedAddress extends Error {}

const allowPrivate = () => !env.production && process.env.WEBHOOK_ALLOW_PRIVATE === 'true'

export function checkOutboundUrl(raw: string): URL {
  const url = new URL(raw)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && allowPrivate())) throw new BlockedAddress('webhook urls have to use https')
  if (url.username || url.password) throw new BlockedAddress('webhook urls can\'t contain a username or password')
  if (url.port && !['443', '8443'].includes(url.port) && !allowPrivate()) throw new BlockedAddress('webhook urls have to use port 443 or 8443')
  return url
}

async function resolvePublic(hostname: string): Promise<{ address: string, family: number }> {
  const host = hostname.replace(/^\[|\]$/g, '')
  const found = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true })
  if (!allowPrivate() && found.some(entry => !isPublicAddress(entry.address))) {
    throw new BlockedAddress('that address is private or reserved')
  }
  if (!found[0]) throw new Error('the host name didn\'t resolve')
  return found[0]
}

const TIMEOUT = 5000

// node's fetch would look the name up a second time, and the answer can change in
// between. this connects to the address that was checked, follows no redirects and
// keeps none of the response body.
export async function postJson(raw: string, body: string, headers: Record<string, string>): Promise<number> {
  const url = checkOutboundUrl(raw)
  const target = await resolvePublic(url.hostname)
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    const req = send(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'user-agent': 'syntraq-webhooks', ...headers },
      lookup: (_host, options, callback) => {
        if (options.all) (callback as unknown as (e: null, a: { address: string, family: number }[]) => void)(null, [target])
        else callback(null, target.address, target.family)
      },
      signal: AbortSignal.timeout(TIMEOUT),
    }, (res) => {
      res.destroy()
      resolve(res.statusCode ?? 0)
    })
    req.on('error', reject)
    req.end(body)
  })
}
