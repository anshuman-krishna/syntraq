import { defineRoute } from '../../utils/route'
import { endSession } from '../../utils/session'

export default defineRoute({ access: 'public' }, ({ event }) => {
  endSession(event)
  return { ok: true }
})
