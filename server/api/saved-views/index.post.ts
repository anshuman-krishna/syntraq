import { viewBody } from '../../../shared/schemas'
import { createView } from '../../services/roster'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: viewBody }, ({ user, body }) => createView(user, body.name, body.filters))
