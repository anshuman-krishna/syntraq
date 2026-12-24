// search results and set-up links point at ?open=<id> or ?new=1. the query is dropped
// once it's been acted on, so closing the form and reloading doesn't bring it back.
export function useOpenFromLink(data: Ref<unknown>, open: (id: string) => void) {
  const route = useRoute()
  watch([data, () => route.query], async ([loaded, query]) => {
    const id = query.new ? 'new' : typeof query.open === 'string' ? query.open : null
    if (!loaded || !id || import.meta.server) return
    await navigateTo({ path: route.path }, { replace: true })
    open(id)
  }, { immediate: true })
}
