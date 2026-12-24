import { viewer } from '../../services/company'
import { defineRoute } from '../../utils/route'

export default defineRoute({ access: 'public' }, ({ user }) => viewer(user))
