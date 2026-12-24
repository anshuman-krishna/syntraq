import { proofFor } from '../../../services/accounts'
import { mfaStatus } from '../../../services/mfa'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => ({ ...mfaStatus(user.id), proof: proofFor(user.id) }))
