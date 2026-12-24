import { approvalBody } from '../../../shared/schemas'
import { requestApproval } from '../../services/approvals'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user', body: approvalBody }, ({ user, body }) => requestApproval(user, body))
