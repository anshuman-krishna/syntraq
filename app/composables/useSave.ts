// wraps a save: one at a time, with the server's own words when it fails
export function useSave() {
  // the first page can be seen before its scripts arrive. a button pressed in between would
  // submit the form the browser's way, which only reloads the page
  const busy = ref(import.meta.server || Boolean(useNuxtApp().isHydrating))
  onMounted(() => {
    busy.value = false
  })
  const error = ref('')
  const field = ref('')

  async function save<T>(run: () => Promise<T>): Promise<T | undefined> {
    if (busy.value) return
    busy.value = true
    error.value = field.value = ''
    try {
      return await run()
    } catch (cause) {
      error.value = errorText(cause)
      field.value = String(errorData(cause).field ?? '')
      return undefined
    } finally {
      busy.value = false
    }
  }
  return { busy, error, field, save }
}
