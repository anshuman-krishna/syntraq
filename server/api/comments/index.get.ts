import { commentQuery } from '../../../shared/schemas'
import { listComments } from '../../services/talk'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', query: commentQuery }, ({ user, query }) => listComments(user.companyId, query.entityType, query.entityId))
