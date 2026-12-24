import type { Shift } from '#shared/roster'

export type DragMode = 'move' | 'start' | 'end'
type Fields = Partial<Pick<Shift, 'employeeId' | 'vehicleId' | 'date' | 'startTime' | 'endTime'>>

interface Options {
  enabled: () => boolean
  find: (id: string) => Shift | undefined
  // given where a drag began, returns what the shift becomes at each later point
  drag: (shift: Shift, start: PointerEvent, mode: DragMode) => (event: PointerEvent) => Fields
  // one press of an arrow key with alt held
  nudge: (shift: Shift, x: number, y: number, resize: boolean) => Fields
  draft: (shift: Shift | null) => void
  commit: () => void
}

const HOLD_MS = 280
const SLOP = 5
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

function focusShift(id: string) {
  void nextTick(() => document.querySelector<HTMLElement>(`[data-shift="${CSS.escape(id)}"]`)?.focus())
}

function focusNeighbour(from: HTMLElement, [dx, dy]: [number, number]) {
  const center = (el: Element) => {
    const { left, top, width, height } = el.getBoundingClientRect()
    return [left + Math.min(width, 80) / 2, top + height / 2] as const
  }
  const [x, y] = center(from)
  let best: { el: HTMLElement, distance: number } | undefined
  for (const el of from.closest('[data-board]')?.querySelectorAll<HTMLElement>('[data-shift]') ?? []) {
    const [ex, ey] = center(el)
    const along = (ex - x) * dx + (ey - y) * dy
    const across = Math.abs(dx ? ey - y : ex - x)
    if (el === from || along < 4) continue
    const distance = along + across * 3
    if (!best || distance < best.distance) best = { el, distance }
  }
  best?.el.focus()
}

// dragging and keyboard moves for both boards. a move is a draft that the page shows in
// place of the real shift until it's committed or dropped.
export function useShiftMoves(options: Options) {
  let justDragged = false
  let holdingKey: string | null = null

  function onPointerdown(shift: Shift, event: PointerEvent, mode: DragMode = 'move') {
    if (!options.enabled() || event.button !== 0 || !event.isPrimary) return
    event.stopPropagation()
    const target = event.currentTarget as HTMLElement
    const touch = event.pointerType === 'touch'
    let place: ((event: PointerEvent) => Fields) | null = null

    const begin = () => {
      place = options.drag(shift, event, mode)
      if (touch) navigator.vibrate?.(10)
      options.draft(shift)
    }
    // with a finger, a short press is a tap and a swipe scrolls. holding picks the shift up.
    const timer = touch ? setTimeout(begin, HOLD_MS) : undefined

    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return
      if (!place) {
        if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) < SLOP) return
        if (touch) return finish(false)
        begin()
      }
      options.draft({ ...shift, ...place!(next) })
    }
    const finish = (commit: boolean) => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape, true)
      target.removeEventListener('touchmove', hold)
      if (!place) return
      place = null
      justDragged = true
      setTimeout(() => justDragged = false)
      if (commit) options.commit()
      else options.draft(null)
    }
    const up = () => finish(true)
    const cancel = () => finish(false)
    const escape = (key: KeyboardEvent) => {
      if (key.key !== 'Escape') return
      key.stopPropagation()
      finish(false)
    }
    // on the element itself: it may be moved in the page mid-drag, and touches stay with it
    const hold = (next: TouchEvent) => {
      if (place) next.preventDefault()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape, true)
    target.addEventListener('touchmove', hold, { passive: false })
  }

  function onKeydown(shift: Shift, event: KeyboardEvent) {
    if (event.key === 'Escape' && holdingKey) {
      event.stopPropagation()
      holdingKey = null
      options.draft(null)
      focusShift(shift.id)
      return
    }
    const arrow = ARROWS[event.key]
    if (!arrow || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    if (!event.altKey) return focusNeighbour(event.currentTarget as HTMLElement, arrow)
    if (!options.enabled()) return
    holdingKey = shift.id
    const current = options.find(shift.id) ?? shift
    options.draft({ ...current, ...options.nudge(current, arrow[0], arrow[1], event.shiftKey) })
    focusShift(shift.id)
  }

  // letting go of alt drops the shift where it is, so a run of presses is one change
  function onKeyup(event: KeyboardEvent) {
    if (event.key !== 'Alt' || !holdingKey) return
    event.preventDefault()
    const id = holdingKey
    holdingKey = null
    options.commit()
    focusShift(id)
  }
  onMounted(() => window.addEventListener('keyup', onKeyup))
  onBeforeUnmount(() => window.removeEventListener('keyup', onKeyup))

  return { onPointerdown, onKeydown, wasDragged: () => justDragged }
}
