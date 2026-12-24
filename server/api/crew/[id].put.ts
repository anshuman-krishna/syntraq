import { crewBody, idParams } from '../../../shared/schemas'
import { saveCrew } from '../../services/crew'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'crew:edit', params: idParams, body: crewBody }, ({ user, params, body }) => saveCrew(user, body, params.id))
