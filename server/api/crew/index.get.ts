import { can } from '../../../shared/access'
import { listCrew } from '../../services/crew'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => listCrew(user.companyId, can(user.role, 'crew:edit')))
