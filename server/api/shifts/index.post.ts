import { shiftBody } from '../../../shared/schemas'
import { createShift } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'roster:edit', body: shiftBody }, ({ user, body }) => createShift(user, body))
