import { can, type Permission } from '#shared/access'
import type { Viewer } from '~~/server/services/company'

export function useViewer() {
  const viewer = useState<Viewer>('viewer', () => ({ user: null, plans: [], has: { demo: false, assistant: false, mail: true, providers: [] } }))
  const user = computed(() => viewer.value.user)

  async function reload() {
    viewer.value = await $fetch<Viewer>('/api/auth/me')
  }

  return {
    viewer, user, reload,
    has: computed(() => viewer.value.has),
    plans: computed(() => viewer.value.plans),
    may: (permission: Permission) => user.value !== null && can(user.value.role, permission),
  }
}
