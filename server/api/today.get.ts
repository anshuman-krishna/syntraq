import { today } from '../services/reports'
import { defineRoute } from '../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => today(user))
