import { idParams, shiftPatchBody } from '../../../../shared/schemas'
import { updateShift } from '../../../services/roster'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'roster:edit', params: idParams, body: shiftPatchBody }, ({ user, params, body: { version, ...fields } }) => updateShift(user, params.id, version, fields))
