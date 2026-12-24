import { crewBody } from '../../../shared/schemas'
import { saveCrew } from '../../services/crew'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'crew:edit', body: crewBody }, ({ user, body }) => saveCrew(user, body))
