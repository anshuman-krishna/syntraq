import { maintenanceBody } from '../../../../shared/schemas'
import { saveMaintenance } from '../../../services/fleet'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'fleet:edit', body: maintenanceBody }, ({ user, body }) => saveMaintenance(user, body))
