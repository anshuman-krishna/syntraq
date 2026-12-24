import { idParams } from '../../../../../shared/schemas'
import { finishRun } from '../../../../services/checklists'
import { defineRoute } from '../../../../utils/route'

export default defineRoute({ access: 'user', params: idParams }, ({ user, params }) => finishRun(user, params.id))
