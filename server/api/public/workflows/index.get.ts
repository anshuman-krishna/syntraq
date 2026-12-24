import { publicWorkflows } from '../../../services/publicApi'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: { scope: 'workflows' } }, ({ key }) => {
  const data = publicWorkflows(key.companyId)
  return { data, total: data.length }
})
