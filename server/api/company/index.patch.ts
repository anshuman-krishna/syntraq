import { companyBody } from '../../../shared/schemas'
import { updateCompany } from '../../services/company'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'company:manage', body: companyBody }, ({ user, body }) => updateCompany(user, body))
