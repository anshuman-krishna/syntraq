import { idParams } from '../../../../shared/schemas'
import { removeShift } from '../../../services/roster'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'roster:edit', params: idParams }, ({ user, params }) => removeShift(user, params.id))
