import { publicEmployees } from '../../../services/publicApi'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: { scope: 'employees' } }, ({ key }) => {
  const data = publicEmployees(key.companyId)
  return { data, total: data.length }
})
