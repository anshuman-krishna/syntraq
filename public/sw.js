// v1 installed a service worker that kept copies of api responses. browsers that still
// have it fetch this file, which empties those caches and removes it.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.map(name => caches.delete(name))))
      .then(() => self.registration.unregister()),
  )
})
