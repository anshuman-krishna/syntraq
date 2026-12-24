import { commentBody } from '../../../shared/schemas'
import { postComment } from '../../services/talk'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: commentBody }, ({ user, body }) => postComment(user, body.entityType, body.entityId, body.content))
