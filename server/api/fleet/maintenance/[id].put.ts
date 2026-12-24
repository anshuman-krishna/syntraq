import { idParams, maintenanceBody } from '../../../../shared/schemas'
import { saveMaintenance } from '../../../services/fleet'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'fleet:edit', params: idParams, body: maintenanceBody }, ({ user, params, body }) => saveMaintenance(user, body, params.id))
