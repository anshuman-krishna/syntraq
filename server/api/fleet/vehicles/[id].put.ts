import { idParams, vehicleBody } from '../../../../shared/schemas'
import { saveVehicle } from '../../../services/fleet'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'fleet:edit', params: idParams, body: vehicleBody }, ({ user, params, body }) => saveVehicle(user, body, params.id))
