// what firefox and safari say when somebody leaves while a script is still on its way
const CUT_OFF = /dynamically imported module|importing a module script failed/i

export default defineNuxtPlugin((nuxt) => {
  let sent = 0
  const report = (error: unknown) => {
    if (sent++ > 5) return
    const { message, stack } = error instanceof Error ? error : { message: String(error), stack: undefined }
    const body = { message: message.slice(0, 500), stack: stack?.slice(0, 4000), path: location.pathname }
    // if the page is still here in a moment, the script is really missing
    setTimeout(() => {
      void $fetch('/api/client-error', { method: 'POST', body }).catch(() => {})
    }, CUT_OFF.test(message) ? 3000 : 0)
  }
  nuxt.hook('vue:error', report)
  nuxt.hook('app:error', report)
  window.addEventListener('unhandledrejection', event => report(event.reason))

  // see public/sw.js
  void navigator.serviceWorker?.getRegistrations().then(all => all.forEach(registration => void registration.update().catch(() => {})))
})
