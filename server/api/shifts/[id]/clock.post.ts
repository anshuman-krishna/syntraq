import { z } from 'zod'
import { idParams } from '../../../../shared/schemas'
import { clock } from '../../../services/clock'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user', params: idParams, body: z.object({ action: z.enum(['start', 'finish']) }) }, ({ user, params, body }) => clock(user, params.id, body.action))
