import { can, type Permission } from '#shared/access'
import type { Viewer } from '~~/server/services/company'

export function useViewer() {
  const viewer = useState<Viewer>('viewer', () => ({ user: null, plans: [], has: { demo: false, assistant: false, mail: true, providers: [] } }))
  const user = computed(() => viewer.value.user)

  async function reload() {
    viewer.value = await $fetch<Viewer>('/api/auth/me')
  }

  // after the server has started a session. a browser that refuses the cookie would only
  // be sent back to the sign-in page without a word
  async function enter(error: Ref<string>, to = '/today') {
    await reload()
    if (user.value) return navigateTo(to)
    error.value = 'your browser didn\'t keep the sign-in cookie. allow cookies for this site, and if it has an https address, use that'
  }

  return {
    viewer, user, reload, enter,
    has: computed(() => viewer.value.has),
    plans: computed(() => viewer.value.plans),
    may: (permission: Permission) => user.value !== null && can(user.value.role, permission),
  }
}
