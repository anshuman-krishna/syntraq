import { z } from 'zod'
import { idParams } from '../../../shared/schemas'
import { setCommentResolved } from '../../services/talk'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', params: idParams, body: z.object({ resolved: z.boolean() }) }, ({ user, params, body }) => {
  setCommentResolved(user, params.id, body.resolved)
  return { ok: true }
})
