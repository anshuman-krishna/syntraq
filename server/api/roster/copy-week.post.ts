import { copyWeekBody } from '../../../shared/schemas'
import { copyWeek } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'roster:edit', body: copyWeekBody }, ({ user, body }) => copyWeek(user, body.from, body.to))
