import { type ChangeEvent, type PointerEvent, useRef } from 'react'

/** Whether a finger that has gone this far, in pixels, is moving what it touched, and not on its way down the page. */
export const sideways = ([x, y]: readonly [number, number]) => Math.abs(x) > 6 && Math.abs(x) > Math.abs(y)

/** Whether the browser scrolls the page with a finger that starts here. It says so only once the finger has moved. */
export const scrollsPast = (e: PointerEvent) => e.pointerType === 'touch' && getComputedStyle(e.currentTarget).touchAction !== 'none'

/**
 * The handlers of a slider that a finger can scroll past. A browser moves a slider as soon as it is touched, and only then
 * finds out that the page is being scrolled. So a touch counts once it goes sideways or is lifted, and not at all if the
 * browser takes it for scrolling. A mouse and the keyboard count at once.
 */
export function useThumb(onChange: (value: number) => void) {
  const touch = useRef<{ from: readonly [number, number]; value?: number } | undefined>(undefined)
  const count = () => {
    const value = touch.current?.value
    touch.current = undefined
    if (value !== undefined) onChange(value)
  }
  return {
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const value = Number(e.target.value)
      if (touch.current) touch.current.value = value
      else onChange(value)
    },
    onPointerDown: (e: PointerEvent) => { touch.current = scrollsPast(e) ? { from: [e.clientX, e.clientY] } : undefined },
    onPointerMove: (e: PointerEvent) => {
      const from = touch.current?.from
      if (from && sideways([e.clientX - from[0], e.clientY - from[1]])) count()
    },
    onPointerUp: count,
    onPointerCancel: () => { touch.current = undefined },
  }
}
