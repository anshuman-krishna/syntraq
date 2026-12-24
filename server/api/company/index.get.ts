import { getCompany } from '../../services/company'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => getCompany(user.companyId))
