import { setResponseHeaders } from 'h3'
import { z } from 'zod'
import { can } from '../../../shared/access'
import { audit } from '../../services/audit'
import { EXPORTS, buildExport } from '../../services/exports'
import { fail } from '../../utils/fail'
import { defineRoute } from '../../utils/route'

export default defineRoute({
  access: 'data:export',
  params: z.object({ name: z.enum(EXPORTS) }),
  query: z.object({ format: z.enum(['csv', 'json']).default('csv') }),
}, ({ event, user, params, query }) => {
  if (params.name === 'audit' && !can(user.role, 'audit:read')) fail(403, 'your role can\'t do that')
  const file = buildExport(user.companyId, params.name, query.format)
  audit(user, 'data.exported', params.name)
  setResponseHeaders(event, { 'Content-Type': file.type, 'Content-Disposition': `attachment; filename="${file.filename}"` })
  return file.content
})
