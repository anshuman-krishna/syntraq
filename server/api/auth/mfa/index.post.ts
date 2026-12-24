import { beginMfa } from '../../../services/mfa'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user', notInDemo: true }, ({ user }) => beginMfa(user.id, user.email))
