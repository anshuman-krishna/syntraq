import { approvers, listApprovals } from '../../services/approvals'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => ({ approvals: listApprovals(user), approvers: approvers(user.companyId) }))
