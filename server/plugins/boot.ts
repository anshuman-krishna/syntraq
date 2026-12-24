import { sealOldSecrets, startCleanup } from '../services/cleanup'
import { appSecret } from '../utils/crypto'

export default defineNitroPlugin((nitro) => {
  // refuse to start without a real secret in production, not on the first sign-in
  appSecret()
  sealOldSecrets()
  const stop = startCleanup()
  nitro.hooks.hook('close', stop)
})
