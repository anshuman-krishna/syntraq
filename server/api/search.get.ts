import { z } from 'zod'
import { search } from '../services/search'
import { defineRoute } from '../utils/route'

export default defineRoute({ access: 'user', query: z.object({ q: z.string().max(100).default('') }) }, ({ user, query }) => search(user.companyId, query.q))
