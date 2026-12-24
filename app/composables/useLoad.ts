// what a page shows. nuxt empties the data when a refresh fails, so one request lost to a weak
// signal would take a half-finished checklist off the screen. here the last answer stays.
export const useLoad = createUseFetch(() => {
  // typed as what it is before the first answer, so pages still have to allow for that
  let last: undefined
  return {
    server: false,
    lazy: true,
    default: () => last,
    onResponse({ response }) {
      if (response.ok) last = response._data as undefined
    },
  }
})
