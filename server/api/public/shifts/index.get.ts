import { z } from 'zod'
import { SHIFT_STATUSES } from '../../../../shared/roster'
import { date } from '../../../../shared/schemas'
import { publicShifts } from '../../../services/publicApi'
import { defineRoute } from '../../../utils/route'

export default defineRoute({
  access: { scope: 'shifts' },
  query: z.object({ date: date.optional(), status: z.enum(SHIFT_STATUSES).optional() }),
}, ({ key, query }) => {
  const data = publicShifts(key.companyId, query)
  return { data, total: data.length }
})
