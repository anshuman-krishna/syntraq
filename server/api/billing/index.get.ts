import { billingOverview } from '../../services/billing'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'billing:manage' }, ({ user }) => billingOverview(user))
