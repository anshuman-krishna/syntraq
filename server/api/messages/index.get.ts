import { messagesQuery } from '../../../shared/schemas'
import { listMessages } from '../../services/talk'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', query: messagesQuery }, ({ user, query }) => listMessages(user.companyId, query.channelId, query.before))
