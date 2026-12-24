// wraps a save: one at a time, with the server's own words when it fails
export function useSave() {
  const busy = ref(false)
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
