import { configuredProviders, listLinks } from '../../../services/oauth'
import { defineRoute } from '../../../utils/route'

export default defineRoute({ access: 'user' }, ({ user }) => ({ linked: listLinks(user.id), available: configuredProviders() }))
