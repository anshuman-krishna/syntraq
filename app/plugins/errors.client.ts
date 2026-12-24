export default defineNuxtPlugin((nuxt) => {
  let sent = 0
  const report = (error: unknown) => {
    if (sent++ > 5) return
    const { message, stack } = error instanceof Error ? error : { message: String(error), stack: undefined }
    void $fetch('/api/client-error', {
      method: 'POST',
      body: { message: message.slice(0, 500), stack: stack?.slice(0, 4000), path: location.pathname },
    }).catch(() => {})
  }
  nuxt.hook('vue:error', report)
  nuxt.hook('app:error', report)
  window.addEventListener('unhandledrejection', event => report(event.reason))

  // see public/sw.js
  void navigator.serviceWorker?.getRegistrations().then(all => all.forEach(registration => void registration.update().catch(() => {})))
})
