import { z } from 'zod'
import { id } from '../../../shared/schemas'
import { markRead } from '../../services/notifications'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: z.object({ id: id.optional() }) }, ({ user, body }) => {
  markRead(user.id, body.id)
  return { ok: true }
})
