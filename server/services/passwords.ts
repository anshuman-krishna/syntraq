import { hash, verify } from '@node-rs/argon2'

// owasp's argon2id baseline
const OPTIONS = { memoryCost: 19456, timeCost: 2, outputLen: 32, parallelism: 1 }

export const hashPassword = (password: string) => hash(password, OPTIONS)

let decoy: Promise<string> | undefined

// with no hash to check, this still does the same work, so the time taken doesn't say
// whether the account exists
export async function checkPassword(stored: string | null | undefined, password: string): Promise<boolean> {
  decoy ??= hashPassword('nobody has this password')
  const matches = await verify(stored ?? await decoy, password, OPTIONS)
  return Boolean(stored) && matches
}
