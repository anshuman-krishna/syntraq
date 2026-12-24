import { runBody } from '../../../../shared/schemas'
import { startRun } from '../../../services/checklists'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user', body: runBody }, ({ user, body }) => startRun(user, body.workflowId, body.vehicleId))
