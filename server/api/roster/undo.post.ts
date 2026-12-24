import { z } from 'zod'
import { id } from '../../../shared/schemas'
import { undoChanges } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'roster:edit', body: z.object({ changeIds: z.array(id).min(1).max(300) }) }, ({ user, body }) => undoChanges(user, body.changeIds))
