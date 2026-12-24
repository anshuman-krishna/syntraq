import { listInvites, listTeam } from '../../services/team'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'team:manage' }, ({ user }) => ({ members: listTeam(user.companyId), invites: listInvites(user.companyId) }))
