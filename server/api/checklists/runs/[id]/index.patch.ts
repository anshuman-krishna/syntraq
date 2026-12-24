import { idParams, runStepBody } from '../../../../../shared/schemas'
import { answerStep } from '../../../../services/checklists'
import { defineRoute } from '../../../../utils/route'

export default defineRoute({ access: 'user', params: idParams, body: runStepBody }, ({ user, params, body }) => answerStep(user, params.id, body))
