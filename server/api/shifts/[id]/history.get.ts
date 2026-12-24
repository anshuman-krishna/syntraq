import { idParams } from '../../../../shared/schemas'
import { shiftHistory } from '../../../services/roster'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user', params: idParams }, ({ user, params }) => shiftHistory(user.companyId, params.id))
