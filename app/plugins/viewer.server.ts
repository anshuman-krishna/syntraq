export default defineNuxtPlugin({
  name: 'viewer',
  enforce: 'pre',
  setup() {
    const viewer = useRequestEvent()?.context.viewer
    if (viewer) useViewer().viewer.value = viewer
  },
})
