import { idParams } from '../../../../shared/schemas'
import { publicEmployees } from '../../../services/publicApi'
import { fail } from '../../../utils/fail'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: { scope: 'employees' }, params: idParams }, ({ key, params }) => ({
  data: publicEmployees(key.companyId, { id: params.id })[0] ?? fail(404, 'no such crew member'),
}))
