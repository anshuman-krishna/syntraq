import { openPortal } from '../../services/billing'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'billing:manage', notInDemo: true }, ({ user }) => openPortal(user))
