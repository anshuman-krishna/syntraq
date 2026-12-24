export interface Toast {
  id: number
  text: string
  tone: 'ok' | 'bad'
  action?: { label: string, run: () => void }
}

let nextId = 0

export function useToast() {
  const toasts = useState<Toast[]>('toasts', () => [])
  const dismiss = (id: number) => toasts.value = toasts.value.filter(toast => toast.id !== id)

  function show(text: string, options: { tone?: Toast['tone'], action?: Toast['action'] } = {}) {
    const toast: Toast = { id: ++nextId, text, tone: options.tone ?? 'ok', ...(options.action ? { action: options.action } : {}) }
    toasts.value = [...toasts.value.slice(-2), toast]
    setTimeout(() => dismiss(toast.id), toast.tone === 'bad' || toast.action ? 8000 : 4000)
  }
  return { toasts, show, dismiss, fail: (error: unknown) => show(errorText(error), { tone: 'bad' }) }
}
