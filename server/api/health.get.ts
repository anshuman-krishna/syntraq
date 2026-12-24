import { health } from '../services/company'
import { defineRoute } from '../utils/route'

export default defineRoute({ access: 'public' }, () => health())
