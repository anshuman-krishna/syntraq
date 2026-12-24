import { idParams } from '../../../../shared/schemas'
import { publicShifts } from '../../../services/publicApi'
import { fail } from '../../../utils/fail'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: { scope: 'shifts' }, params: idParams }, ({ key, params }) => ({
  data: publicShifts(key.companyId, { id: params.id })[0] ?? fail(404, 'no such shift'),
}))
