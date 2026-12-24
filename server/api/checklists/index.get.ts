import { listChecklists, listRuns } from '../../services/checklists'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => ({ checklists: listChecklists(user.companyId), runs: listRuns(user.companyId) }))
