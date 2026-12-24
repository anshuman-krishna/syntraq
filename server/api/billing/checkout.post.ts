import { checkoutBody } from '../../../shared/schemas'
import { startCheckout } from '../../services/billing'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'billing:manage', body: checkoutBody, notInDemo: true }, ({ user, body }) => startCheckout(user, body.planId))
