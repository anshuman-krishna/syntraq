// wraps a save: one at a time, with the server's own words when it fails. by the time they come the
// form may be closed or open for something else, so a form that can be says what it is about, and
// the bad news is given with that name instead of in a form it doesn't belong to
export function useSave(about?: () => string) {
  const { show } = useToast()
  // the first page can be seen before its scripts arrive. a button pressed in between would
  // submit the form the browser's way, which only reloads the page
  const busy = ref(import.meta.server || Boolean(useNuxtApp().isHydrating))
  onMounted(() => {
    busy.value = false
  })
  let left = false
  onBeforeUnmount(() => left = true)
  const error = ref('')
  const field = ref('')

  async function save<T>(run: () => Promise<T>): Promise<T | undefined> {
    if (busy.value) return
    busy.value = true
    error.value = field.value = ''
    const what = about?.()
    try {
      return await run()
    } catch (cause) {
      if (what && (left || about!() !== what)) show(`not saved: ${what}. ${errorText(cause)}`, { tone: 'bad' })
      else {
        error.value = errorText(cause)
        field.value = String(errorData(cause).field ?? '')
      }
      return undefined
    } finally {
      busy.value = false
    }
  }
  return { busy, error, field, save }
}
