import { idParams } from '../../../../shared/schemas'
import { rotateKey } from '../../../services/apiKeys'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'integrations:manage', params: idParams, notInDemo: true }, ({ user, params }) => rotateKey(user, params.id))
