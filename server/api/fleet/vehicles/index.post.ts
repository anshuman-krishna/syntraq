import { vehicleBody } from '../../../../shared/schemas'
import { saveVehicle } from '../../../services/fleet'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'fleet:edit', body: vehicleBody }, ({ user, body }) => saveVehicle(user, body))
