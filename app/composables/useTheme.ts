export function useTheme() {
  const cookie = useCookie<'light' | 'dark' | undefined>('theme', { maxAge: 31_536_000, sameSite: 'lax' })
  const theme = computed(() => cookie.value === 'light' || cookie.value === 'dark' ? cookie.value : undefined)
  return { theme, setTheme: (value: 'light' | 'dark' | undefined) => cookie.value = value }
}
