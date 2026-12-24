import { inviteBody } from '../../../../shared/schemas'
import { invite } from '../../../services/team'
import { enforceLimit } from '../../../utils/limit'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'team:manage', body: inviteBody, notInDemo: true }, ({ event, user, body }) => {
  enforceLimit(event, 'outbound', user.companyId)
  return invite(user, body.email, body.role)
})
