import { idParams } from '../../../../shared/schemas'
import { publicVehicles } from '../../../services/publicApi'
import { fail } from '../../../utils/fail'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: { scope: 'vehicles' }, params: idParams }, ({ key, params }) => ({
  data: publicVehicles(key.companyId, { id: params.id })[0] ?? fail(404, 'no such vehicle'),
}))
