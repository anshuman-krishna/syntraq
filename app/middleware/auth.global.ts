import type { Permission } from '#shared/access'

declare module '#app' {
  interface PageMeta {
    // the permission a page is for. the api checks it again; this only spares people a page of errors.
    needs?: Permission
  }
}

const SIGNED_OUT = ['/login', '/register', '/forgot-password', '/reset-password']
const ANYONE = ['/', '/join']

export default defineNuxtRouteMiddleware((to) => {
  const { user, may } = useViewer()
  if (user.value) {
    if (SIGNED_OUT.includes(to.path) || to.path === '/') return navigateTo('/today')
    if (to.meta.needs && !may(to.meta.needs)) return navigateTo('/today')
    return
  }
  if (SIGNED_OUT.includes(to.path) || ANYONE.includes(to.path) || to.matched.length === 0) return
  return navigateTo({ path: '/login', query: { next: to.fullPath } })
})
