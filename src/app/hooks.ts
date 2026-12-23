import { type RefObject, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'

/** The size of an element's content box in CSS pixels. Zero until it is on the page. */
export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const read = () => {
      const [width, height] = [element.clientWidth, element.clientHeight]
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }))
    }
    read()
    const watcher = new ResizeObserver(read)
    watcher.observe(element)
    return () => { watcher.disconnect() }
  }, [ref])
  return size
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore((changed) => {
    const list = matchMedia(query)
    list.addEventListener('change', changed)
    return () => { list.removeEventListener('change', changed) }
  }, () => matchMedia(query).matches)
}

export const useCalm = () => useMedia('(prefers-reduced-motion: reduce)')

/** Side by side, stacked, or one at a time. */
export type Arrangement = 'wide' | 'tall' | 'phone'
export function useArrangement(): Arrangement {
  const phone = useMedia('(max-width: 699px), (max-height: 519px)')
  const wide = useMedia('(min-width: 960px) and (min-aspect-ratio: 11/10)')
  return phone ? 'phone' : wide ? 'wide' : 'tall'
}

/** A slowly growing number that comes to rest a few seconds after `restart` last changed. */
export function useDrift(restart: unknown, on: boolean): number {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    if (!on) return
    let last = performance.now()
    const end = last + 9000
    let id = requestAnimationFrame(function tick(now) {
      const step = Math.min(50, Math.max(0, now - last)) / 1000
      last = now
      if (now >= end) return
      setPhase((p) => p + step * 0.9 * Math.min(1, (end - now) / 2000))
      id = requestAnimationFrame(tick)
    })
    return () => { cancelAnimationFrame(id) }
  }, [restart, on])
  return phase
}
