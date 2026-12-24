import { messageBody } from '../../../shared/schemas'
import { postMessage } from '../../services/talk'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: messageBody }, ({ user, body }) => postMessage(user, body.channelId, body.content))
