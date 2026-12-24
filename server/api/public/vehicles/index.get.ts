import { publicVehicles } from '../../../services/publicApi'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: { scope: 'vehicles' } }, ({ key }) => {
  const data = publicVehicles(key.companyId)
  return { data, total: data.length }
})
